
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, StringConstraints

# Limits on what a client may send. Blank or oversized input is rejected with 422
# before any model call is made.
MAX_MESSAGE_CHARS = 20_000  # roughly 5k tokens; long pasted passages still fit
MAX_HISTORY_MESSAGES = 40

UserText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_MESSAGE_CHARS)]
ImagePrompt = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]
SessionRef = Annotated[str, StringConstraints(min_length=1, max_length=64)]


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: Annotated[str, StringConstraints(max_length=50_000)]


def _keep_recent(history: list[ChatMessage]) -> list[ChatMessage]:
    # The frontend sends the whole conversation; long chats keep working on the
    # most recent turns instead of failing validation.
    return history[-MAX_HISTORY_MESSAGES:]


History = Annotated[list[ChatMessage], AfterValidator(_keep_recent)]

Match = Literal["both", "meaning", "words"]


class ChatResponse(BaseModel):
    reply: str
    model: str | None = None  # the Gemini model that answered (after any fallback)
    saved: bool = False       # written to the chat's history; False if storage was unreachable


class Citation(BaseModel):
    # File the chunk came from. None for indexes built before sources were stored.
    source: str | None = None
    page: int  # 0 for DOCX, which has no pages
    section: str | None = None  # DOCX heading, when there is one
    chunk: str  # the passage text the answer was given
    number: int | None = None  # the [n] the answer uses for it
    cited: bool = True  # whether the answer actually referred to it
    match: Match | None = None  # found by meaning, by exact words, or both
    strength: float | None = None  # 0 to 1, how highly it ranked


class RetrievedPassage(BaseModel):
    """One passage the search looked at, kept or not: the "how this answer was found" rows."""
    source: str | None = None
    page: int = 0
    section: str | None = None
    number: int | None = None  # set when it was passed to the model
    match: Match
    strength: float
    kept: bool


class RetrievalInfo(BaseModel):
    mode: Literal["hybrid", "keywords"]  # keywords: the question could not be embedded just now
    passages: list[RetrievedPassage]


class PDFQueryResponse(BaseModel):
    answer: str
    citations: list[Citation]
    model: str | None = None
    # "answer": written by a model. "passages": every model was out of quota or down,
    # so the best-matching passages are returned on their own.
    # "not_found": even a second, wider look found nothing; the closest passages come with it.
    kind: Literal["answer", "passages", "not_found"] = "answer"
    resumes_at: str | None = None  # kind "passages": when written answers should be back (ISO, UTC)
    retrieval: RetrievalInfo | None = None
    saved: bool = False


class ImageQueryResponse(BaseModel):
    answer: str
    model: str | None = None


class GenerateImageRequest(BaseModel):
    prompt: ImagePrompt


class GenerateImageResponse(BaseModel):
    image_base64: str
