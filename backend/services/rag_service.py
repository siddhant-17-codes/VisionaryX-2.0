import re
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta

from config.logger import setup_logger
from core.chunker import extract_chunks_from_file
from core.exceptions import (
    DocumentProcessingError,
    LLMQuotaError,
    LLMUnavailableError,
    SessionNotFoundError,
    UnsupportedFileTypeError,
    VisionaryXError,
)
from core.vector_store import build_vector_store, load_indexed_documents
from models.schemas import ChatMessage, Citation, PDFQueryResponse, RetrievalInfo, RetrievedPassage
from services.gemini_service import NOT_IN_DOCUMENTS, classify_google_error, query_with_context, suggest_questions
from services.retrieval import Passage, adaptive_threshold, retrieve

logger = setup_logger("visionaryx.rag")

NO_MATCH = "No relevant content found in the uploaded documents."
PASSAGES_ONLY = ("Written answers are paused until the AI quota resets. "
                 "These passages from your files match the question best.")
FOLLOW_UP_WORDS = 6  # "and the cost?" alone embeds poorly; search with the previous question too


# Kept under its old name: scripts/rag_walkthrough.py and the tests import it from here.
_adaptive_threshold = adaptive_threshold


@dataclass
class SkippedFile:
    filename: str
    reason: str


@dataclass
class ProcessedFiles:
    questions: list[str]
    indexed: list[str]
    skipped: list[SkippedFile] = field(default_factory=list)
    persisted: bool = True


def process_files(session_id: str, owner_id: str, files: list[tuple[bytes, str]]) -> ProcessedFiles:
    """Index every readable file. A file that can't be read is skipped with its reason;
    only when none can be read does the upload fail."""
    chunked, skipped, first_error = [], [], None
    for file_bytes, filename in files:
        try:
            chunked.append((filename, extract_chunks_from_file(file_bytes, filename)))
        except (DocumentProcessingError, UnsupportedFileTypeError) as e:
            logger.warning(f"Skipping {filename}: {e.message}")
            skipped.append(SkippedFile(filename, e.message))
            first_error = first_error or e
    if not chunked:
        raise first_error

    try:
        indexed = build_vector_store(session_id, owner_id, chunked)
    except VisionaryXError:
        raise
    except Exception as e:
        logger.error(f"Indexing failed for session={session_id}: {e}")
        # An embedding quota or timeout is not a problem with the document.
        raise classify_google_error(e) or DocumentProcessingError(str(e)) from e

    combined_text = " ".join(c.text for _, chunks in chunked for c in chunks[:20])
    questions = suggest_questions(combined_text)
    logger.info(f"Session {session_id} ready | {len(chunked)} indexed | {len(skipped)} skipped")
    return ProcessedFiles(questions=questions, indexed=[name for name, _ in chunked],
                          skipped=skipped, persisted=indexed.persisted)


def _cite(doc, citations: list[Citation], seen: set):
    """One citation per (file, page, section): "page 1" alone is ambiguous across files."""
    meta = doc.metadata
    key = (meta.get("source"), meta.get("page", 0), meta.get("section"))
    if key not in seen:
        seen.add(key)
        citations.append(Citation(source=key[0], page=key[1], section=key[2], chunk=doc.page_content[:200] + "..."))


def _location(doc) -> tuple:
    meta = doc.metadata
    return meta.get("source"), meta.get("page", 0), meta.get("section")


@dataclass
class _Source:
    number: int
    passages: list[Passage]

    @property
    def doc(self):
        return self.passages[0].doc

    @property
    def text(self) -> str:
        return "\n…\n".join(p.doc.page_content for p in self.passages)

    def label(self) -> str:
        source, page, section = _location(self.doc)
        where = f"section: {section}" if section else (f"page {page}" if page else "")
        return ", ".join(part for part in (source or "document", where) if part)


def _number_sources(kept: list[Passage]) -> list[_Source]:
    """Kept passages grouped by (file, page, section) and numbered in rank order, so
    the model, the citations and the UI all use the same [n]."""
    sources: dict[tuple, _Source] = {}
    for passage in kept:
        key = _location(passage.doc)
        if key not in sources:
            sources[key] = _Source(number=len(sources) + 1, passages=[])
        sources[key].passages.append(passage)
    return list(sources.values())


_CITE = re.compile(r"\[(\d+(?:\s*[,;]\s*\d+)*)\]")


def cited_numbers(answer: str, valid: set[int]) -> set[int]:
    found = {int(n) for group in _CITE.findall(answer) for n in re.split(r"[,;]", group)}
    return found & valid


def _retrieval_info(mode: str, passages: list[Passage], numbers: dict[tuple, int]) -> RetrievalInfo:
    rows = []
    for p in passages:
        source, page, section = _location(p.doc)
        rows.append(RetrievedPassage(source=source, page=page, section=section,
                                     number=numbers.get(_location(p.doc)) if p.kept else None,
                                     match=p.match, strength=p.strength, kept=p.kept))
    return RetrievalInfo(mode=mode, passages=rows)


def _search_text(question: str, history: list[ChatMessage]) -> str:
    if len(question.split()) <= FOLLOW_UP_WORDS:
        previous = next((m.content for m in reversed(history) if m.role == "user"), None)
        if previous:
            return f"{previous}\n{question}"
    return question


def query_documents(
    session_id: str, owner_id: str, question: str, history: list[ChatMessage]
) -> PDFQueryResponse:
    logger.info(f"Query | session={session_id} | question='{question[:60]}...'")

    indexed = load_indexed_documents(session_id, owner_id)
    if indexed is None:
        logger.warning(f"Session not found: {session_id}")
        raise SessionNotFoundError(session_id)

    found = retrieve(indexed, _search_text(question, history))
    if not found.passages:
        return PDFQueryResponse(answer=NO_MATCH, citations=[],
                                retrieval=RetrievalInfo(mode=found.mode, passages=[]))

    sources = _number_sources(found.kept)
    numbers = {_location(s.doc): s.number for s in sources}
    info = _retrieval_info(found.mode, found.passages, numbers)

    def citations(cited: set[int]) -> list[Citation]:
        out = []
        for s in sources:
            source, page, section = _location(s.doc)
            best = s.passages[0]
            out.append(Citation(source=source, page=page, section=section, chunk=s.text, number=s.number,
                                cited=s.number in cited, match=best.match, strength=best.strength))
        return out

    context = "\n\n".join(f"[{s.number}] ({s.label()})\n{s.text}" for s in sources)
    try:
        generated = query_with_context(question, context, history)
    except (LLMQuotaError, LLMUnavailableError) as e:
        # Search still worked: hand back the passages instead of an error.
        logger.warning(f"No model could answer ({type(e).__name__}); returning passages only")
        retry_after = getattr(e, "retry_after", None)
        resumes_at = (datetime.now(UTC) + timedelta(seconds=retry_after)).isoformat() if retry_after else None
        return PDFQueryResponse(answer=PASSAGES_ONLY, citations=citations(set()), kind="passages",
                                resumes_at=resumes_at, retrieval=info)

    cited = cited_numbers(generated.text, set(numbers.values()))
    if not cited and NOT_IN_DOCUMENTS not in generated.text:
        # The model ignored the [n] format: every passage it was given may have been used.
        cited = set(numbers.values())
    logger.info(f"Answered with {len(sources)} sources | cited {sorted(cited)} | model={generated.model}")
    return PDFQueryResponse(answer=generated.text, citations=citations(cited), model=generated.model,
                            retrieval=info)
