import threading
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

import httpx
from google.genai import errors as genai_errors
from google.genai import types

from config.logger import setup_logger
from config.settings import get_settings
from core.exceptions import (
    InvalidImageError,
    LLMError,
    LLMQuotaError,
    LLMUnavailableError,
    UpstreamTimeoutError,
    VisionaryXError,
)
from core.genai_client import get_client
from models.schemas import ChatMessage

settings = get_settings()
logger = setup_logger("visionaryx.gemini")

class _Model:
    """One model in the fallback chain. Tests replace these with fakes."""

    def __init__(self, name: str):
        self.name = name

    def generate_content(self, contents, config: types.GenerateContentConfig | None = None):
        return get_client().models.generate_content(model=self.name, contents=contents, config=config)

    def generate_content_stream(self, contents, config: types.GenerateContentConfig | None = None):
        return get_client().models.generate_content_stream(model=self.name, contents=contents, config=config)


_chain = [(name, _Model(name)) for name in settings.gemini_model_list]
# Suggested questions are a nice-to-have, so they use lite models only and never spend
# the main model's small daily quota.
_suggest_chain = [(name, _Model(name)) for name in settings.gemini_suggest_model_list]

# HTTP statuses worth trying the next model for: out of quota, retired, overloaded.
_FALLBACK_CODES = {429, 404, 500, 503, 504}

GEMINI_IMAGE_TYPES = {"image/png", "image/jpeg", "image/webp", "image/heic", "image/heif"}

NOT_IN_DOCUMENTS = "This information is not available in the uploaded documents."

RAG_INSTRUCTION = f"""You are a precise document assistant. Answer ONLY from the provided context (numbered passages).
- If the passages do not contain the answer, reply exactly: "{NOT_IN_DOCUMENTS}"
- After each sentence that uses a passage, add its number in square brackets, for example [2].
  Cite two passages as [1][3]. Only use numbers that appear in the context.
- Be specific: keep names, dates, figures and units exactly as written."""


def _should_fall_back(exc: Exception) -> bool:
    if isinstance(exc, genai_errors.APIError):
        return exc.code in _FALLBACK_CODES
    return isinstance(exc, (httpx.TimeoutException, TimeoutError))


def classify_google_error(exc: BaseException) -> VisionaryXError | None:
    """Map a Gemini API failure (possibly wrapped) to a typed error by HTTP status or
    exception type, never by message text. None if it is not one."""
    while exc is not None:
        if isinstance(exc, VisionaryXError):
            return exc
        if isinstance(exc, (httpx.TimeoutException, TimeoutError)):
            return UpstreamTimeoutError()
        if isinstance(exc, genai_errors.APIError):
            if exc.code == 429:
                return LLMQuotaError()
            if exc.code == 504:
                return UpstreamTimeoutError()
            if exc.code in (404, 500, 503):
                return LLMUnavailableError()
            return LLMError(str(exc))
        exc = exc.__cause__
    return None


@dataclass(frozen=True)
class Generated:
    text: str
    model: str  # the model in the chain that actually answered, shown in the UI


# When every model last ran out of quota, for /api/status. A success clears it.
AI_LIMIT_SHOWN_FOR = timedelta(minutes=15)
_ai_limited_at: datetime | None = None
_ai_lock = threading.Lock()


def ai_limited_since() -> datetime | None:
    with _ai_lock:
        if _ai_limited_at and datetime.now(UTC) - _ai_limited_at < AI_LIMIT_SHOWN_FOR:
            return _ai_limited_at
    return None


def _set_ai_limited(limited: bool) -> None:
    global _ai_limited_at
    with _ai_lock:
        _ai_limited_at = datetime.now(UTC) if limited else None


def _is_quota(exc: Exception) -> bool:
    return isinstance(exc, genai_errors.APIError) and exc.code == 429


def _generate(contents, system: str | None = None, chain=None) -> Generated:
    config = types.GenerateContentConfig(system_instruction=system) if system else None
    last_error: Exception | None = None
    failures: list[Exception] = []
    for name, model in chain or _chain:
        try:
            response = model.generate_content(contents, config=config)
        except Exception as e:
            if not _should_fall_back(e):
                raise
            logger.warning(f"Gemini model {name} failed ({type(e).__name__}): {e}")
            last_error = e
            failures.append(e)
            continue
        if not response.text:
            # Blocked by safety filters or no candidates: retrying another model won't help.
            raise LLMError(f"{name} returned no text")
        if chain is None:
            _set_ai_limited(False)
        return Generated(response.text, name)
    if chain is None and failures and all(_is_quota(e) for e in failures):
        _set_ai_limited(True)
    raise last_error or LLMUnavailableError()


def _as_llm_error(e: Exception) -> VisionaryXError:
    return classify_google_error(e) or LLMError(str(e))


def _turns(history: list[ChatMessage]) -> list[types.Content]:
    """Conversation history as real multi-turn contents (Gemini calls the assistant 'model')."""
    return [
        types.Content(role="user" if m.role == "user" else "model", parts=[types.Part(text=m.content)])
        for m in history
        if m.content.strip()
    ]


def _user(text: str) -> types.Content:
    return types.Content(role="user", parts=[types.Part(text=text)])


def chat(message: str, history: list[ChatMessage]) -> Generated:
    try:
        logger.debug(f"Chat request | history_length={len(history)}")
        reply = _generate([*_turns(history), _user(message)])
        logger.debug("Chat response received successfully")
        return reply
    except Exception as e:
        logger.error(f"Chat failed: {e}")
        raise _as_llm_error(e) from e


def query_with_context(question: str, context: str, history: list[ChatMessage]) -> Generated:
    try:
        logger.debug(f"RAG query | context_length={len(context)} | history={len(history)}")
        turn = _user(f"Context (numbered passages):\n{context}\n\nQuestion: {question}")
        answer = _generate([*_turns(history), turn], system=RAG_INSTRUCTION)
        logger.debug("RAG query response received")
        return answer
    except Exception as e:
        logger.error(f"RAG query failed: {e}")
        raise _as_llm_error(e) from e


def suggest_questions(document_summary: str) -> list[str]:
    try:
        logger.debug("Generating suggested questions")
        prompt = f"""Based on the following document content, generate exactly 3 insightful questions
a user might want to ask. Return only the questions, one per line, no numbering or bullets.

Document content:
{document_summary[:3000]}

3 questions:"""
        text = _generate(prompt, chain=_suggest_chain).text
        lines = [line.strip() for line in text.strip().split("\n") if line.strip()]
        questions = lines[:3]
        logger.info(f"Generated {len(questions)} suggested questions")
        return questions
    except Exception as e:
        logger.warning(f"Suggest questions failed (non-critical): {e}")
        return []


def analyze_image(image_bytes: bytes, prompt: str) -> Generated:
    import io

    import PIL.Image
    try:
        image = PIL.Image.open(io.BytesIO(image_bytes))
        image.load()
        mime_type = PIL.Image.MIME.get(image.format or "")
        if mime_type not in GEMINI_IMAGE_TYPES:
            # e.g. GIF (first frame) or BMP: Gemini doesn't accept them, so send a PNG.
            png = io.BytesIO()
            image.convert("RGBA").save(png, format="PNG")
            image_bytes, mime_type = png.getvalue(), "image/png"
    except (OSError, ValueError, PIL.Image.DecompressionBombError) as e:  # OSError covers UnidentifiedImageError
        raise InvalidImageError() from e
    try:
        logger.debug(f"Image analysis | prompt='{prompt[:50]}...'")
        answer = _generate([types.Part.from_bytes(data=image_bytes, mime_type=mime_type), prompt])
        logger.debug("Image analysis complete")
        return answer
    except Exception as e:
        logger.error(f"Image analysis failed: {e}")
        raise _as_llm_error(e) from e


# ── Streaming ────────────────────────────────────────────────────────────────

def _stream(contents, system: str | None = None) -> tuple[str, Iterator[str]]:
    """Start the first model in the chain that accepts the request and return its name
    and its text as it arrives. Falling back to the next model is only possible before
    the first piece of text: after that the visitor is already reading it."""
    config = types.GenerateContentConfig(system_instruction=system) if system else None
    last_error: Exception | None = None
    failures: list[Exception] = []
    for name, model in _chain:
        try:
            pieces = iter(model.generate_content_stream(contents, config=config))
            first = next(pieces)  # quota and overload errors surface here
        except StopIteration:
            raise LLMError(f"{name} returned no text") from None
        except Exception as e:
            if not _should_fall_back(e):
                raise
            logger.warning(f"Gemini model {name} failed to start streaming ({type(e).__name__}): {e}")
            last_error = e
            failures.append(e)
            continue
        _set_ai_limited(False)

        def text(first=first, pieces=pieces):
            if first.text:
                yield first.text
            for piece in pieces:
                if piece.text:
                    yield piece.text
        return name, text()
    if failures and all(_is_quota(e) for e in failures):
        _set_ai_limited(True)
    raise last_error or LLMUnavailableError()


def _typed_stream(start) -> tuple[str, Iterator[str]]:
    try:
        name, pieces = start()
    except Exception as e:
        raise _as_llm_error(e) from e

    def guarded():
        try:
            yield from pieces
        except Exception as e:
            raise _as_llm_error(e) from e
    return name, guarded()


def stream_chat(message: str, history: list[ChatMessage]) -> tuple[str, Iterator[str]]:
    return _typed_stream(lambda: _stream([*_turns(history), _user(message)]))


def stream_query_with_context(question: str, context: str, history: list[ChatMessage]) -> tuple[str, Iterator[str]]:
    turn = _user(f"Context (numbered passages):\n{context}\n\nQuestion: {question}")
    return _typed_stream(lambda: _stream([*_turns(history), turn], system=RAG_INSTRUCTION))
