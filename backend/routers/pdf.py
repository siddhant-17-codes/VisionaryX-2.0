import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field

from config.logger import setup_logger
from core.exceptions import (
    FileTooLargeError,
    LLMQuotaError,
    LLMUnavailableError,
    SessionNotFoundError,
    VisionaryXError,
)
from core.rate_limit import gemini_limit, upload_limit
from core.storage import update_session_pdf
from core.vector_store import indexed_files, load_indexed_documents, without_file
from models.schemas import History, PDFQueryResponse, SessionRef, UserText
from routers.deps import (
    MAX_DOCUMENT_BYTES,
    MAX_DOCUMENTS,
    UNREACHABLE,
    lookup_session,
    owner_id,
    read_capped,
    save_turn,
)
from routers.streaming import event, sse
from services.gemini_service import stream_query_with_context
from services.rag_service import (
    could_be_miss,
    finish,
    is_miss,
    not_found,
    passages_only,
    prepare_query,
    process_files,
    query_documents,
    widen,
)
from services.sample_service import SAMPLE_FILES, SAMPLE_QUESTIONS, open_samples

router = APIRouter(prefix="/api/pdf", tags=["pdf"])
logger = setup_logger("visionaryx.pdf_router")

# Legacy .doc (binary Word 97) can't be parsed by python-docx, so it is refused up front.
SUPPORTED_EXTENSIONS = {".pdf", ".docx"}


class SkippedFileOut(BaseModel):
    filename: str
    reason: str


class UploadResponse(BaseModel):
    session_id: str
    questions: list[str]
    files_processed: int
    files: list[str] = []                 # the files that were indexed
    skipped: list[SkippedFileOut] = []    # files that could not be read, with the reason
    saved: bool = True                    # False: kept in server memory only (storage unreachable)


class RemoveFileRequest(BaseModel):
    session_id: SessionRef
    filename: str = Field(min_length=1, max_length=255)
    chat_session_id: SessionRef | None = None


class SampleRequest(BaseModel):
    chat_session_id: SessionRef | None = None


class PersistentPDFQueryRequest(BaseModel):
    question: UserText
    session_id: SessionRef
    history: History = []
    chat_session_id: SessionRef | None = None


def _extension(filename: str) -> str:
    return "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ""


@router.post("/upload", response_model=UploadResponse)
def upload_files(
    _: None = Depends(upload_limit),
    files: list[UploadFile] = File(...),
    chat_session_id: str | None = Form(None, max_length=64),
    add_to: str | None = Form(None, max_length=64),
    owner: str = Depends(owner_id),
):
    """New files make a new index; with `add_to`, they join that index's files
    (up to MAX_DOCUMENTS in all) so one conversation can cover all of them."""
    if not files:
        raise HTTPException(status_code=400, detail="No files uploaded.")
    if len(files) > MAX_DOCUMENTS:
        raise FileTooLargeError(f"Upload at most {MAX_DOCUMENTS} files at a time.")
    chat_session = lookup_session(chat_session_id, owner)

    base, existing = None, []
    if add_to:
        base = load_indexed_documents(add_to, owner)
        if base is None:
            raise SessionNotFoundError(add_to)
        existing = indexed_files(base)

    file_data, unsupported = [], []
    for f in files:
        if f.filename in existing:
            unsupported.append(SkippedFileOut(filename=f.filename, reason="Already in this conversation."))
            continue
        if _extension(f.filename) not in SUPPORTED_EXTENSIONS:
            unsupported.append(SkippedFileOut(
                filename=f.filename,
                reason="Only PDF and Word (.docx) files can be read. Save older .doc files as .docx first."))
            continue
        file_data.append((read_capped(f, MAX_DOCUMENT_BYTES), f.filename))
    if not file_data:
        if existing and len(unsupported) == len(files) and all(s.reason.startswith("Already") for s in unsupported):
            raise HTTPException(status_code=400, detail="These files are already in this conversation.")
        raise HTTPException(status_code=400, detail=f"Unsupported file: {files[0].filename}. Upload PDF or DOCX only.")
    if len(existing) + len(file_data) > MAX_DOCUMENTS:
        room = MAX_DOCUMENTS - len(existing)
        raise FileTooLargeError(
            f"A conversation can hold {MAX_DOCUMENTS} files and this one has {len(existing)}. "
            + (f"Add at most {room} more, or start a new conversation." if room
               else "Start a new conversation for more."))

    session_id = str(uuid.uuid4())  # a new id even when adding: the old index stays as it was
    result = process_files(session_id, owner, file_data, base)
    all_files = existing + result.indexed

    linked = chat_session is None
    if chat_session not in (None, UNREACHABLE):
        try:
            update_session_pdf(chat_session, session_id, all_files)
            linked = True
            logger.info(f"Linked PDF session {session_id} to chat session {chat_session_id}")
        except Exception as e:
            logger.error(f"Could not link PDF session {session_id} to chat {chat_session_id}: {e}")
    if chat_session is UNREACHABLE:
        linked = False

    return UploadResponse(
        session_id=session_id,
        questions=result.questions,
        files_processed=len(result.indexed),
        files=all_files,
        skipped=unsupported + [SkippedFileOut(filename=s.filename, reason=s.reason) for s in result.skipped],
        saved=result.persisted and linked,
    )


@router.post("/remove", response_model=UploadResponse)
def remove_file(request: RemoveFileRequest, owner: str = Depends(owner_id)):
    """Take one file out of a conversation's files (a wrong upload). The other files'
    passages are kept as they are; the old index is left untouched under its own id."""
    chat_session = lookup_session(request.chat_session_id, owner)
    base = load_indexed_documents(request.session_id, owner)
    if base is None:
        raise SessionNotFoundError(request.session_id)
    files = indexed_files(base)
    if request.filename not in files:
        raise HTTPException(status_code=400, detail=f"{request.filename} isn't in this conversation.")
    if len(files) == 1:
        raise HTTPException(status_code=400, detail="This is the only file. Start a new conversation instead.")

    session_id = str(uuid.uuid4())
    indexed = without_file(session_id, owner, base, request.filename)
    remaining = [f for f in files if f != request.filename]
    linked = chat_session is None
    if chat_session not in (None, UNREACHABLE):
        try:
            update_session_pdf(chat_session, session_id, remaining)
            linked = True
        except Exception as e:
            logger.error(f"Could not link PDF session {session_id} to chat {request.chat_session_id}: {e}")
    return UploadResponse(session_id=session_id, questions=[], files_processed=len(remaining), files=remaining,
                          saved=indexed.persisted and linked)


@router.post("/sample", response_model=UploadResponse, dependencies=[Depends(upload_limit)])
def open_sample_files(request: SampleRequest, owner: str = Depends(owner_id)):
    """The two fictional Lumen Ridge files, ready to ask about. Indexed once for everyone,
    so this costs no embedding quota; the questions are fixed, so it costs no chat quota."""
    chat_session = lookup_session(request.chat_session_id, owner)
    session_id, persisted = open_samples(owner)
    linked = chat_session is None
    if chat_session not in (None, UNREACHABLE):
        try:
            update_session_pdf(chat_session, session_id, SAMPLE_FILES)
            linked = True
        except Exception as e:
            logger.error(f"Could not link sample session {session_id}: {e}")
    return UploadResponse(session_id=session_id, questions=SAMPLE_QUESTIONS, files_processed=len(SAMPLE_FILES),
                          files=SAMPLE_FILES, saved=persisted and linked)


def _kept(result: PDFQueryResponse) -> dict:
    """What a restored conversation needs to show an answer as it was: its sources
    (with their text, so they open even after the index has expired) and the trace."""
    return result.model_dump(mode="json", include={"citations", "retrieval", "kind", "resumes_at"})


@router.post("/query", response_model=PDFQueryResponse, dependencies=[Depends(gemini_limit)])
def query_pdf(request: PersistentPDFQueryRequest, owner: str = Depends(owner_id)):
    chat_session = lookup_session(request.chat_session_id, owner)
    result = query_documents(request.session_id, owner, request.question, request.history)
    result.saved = save_turn(chat_session, request.question, result.answer,
                             result.model if result.kind == "answer" else None, _kept(result))
    return result


@router.post("/query/stream", dependencies=[Depends(gemini_limit)])
def stream_pdf_query(request: PersistentPDFQueryRequest, owner: str = Depends(owner_id)):
    chat_session = lookup_session(request.chat_session_id, owner)
    prepared = prepare_query(request.session_id, owner, request.question, request.history)

    def attempt(prep, out: dict):
        """One model pass, streamed. Text that may still become the "not in the documents"
        sentence is held back; out gets the text, the model and whether anything was shown."""
        model, pieces = stream_query_with_context(request.question, prep.context, request.history)
        out.update(model=model, parts=[], shown=False)
        yield event("model", {"model": model})
        held = ""
        for piece in pieces:
            out["parts"].append(piece)
            if out["shown"]:
                yield event("delta", {"text": piece})
                continue
            held += piece
            if not could_be_miss(held):
                out["shown"] = True
                yield event("delta", {"text": held})
        text = "".join(out["parts"])
        if not out["shown"] and not is_miss(text) and text:
            out["shown"] = True
            yield event("delta", {"text": text})

    def events():
        yield event("retrieval", prepared.info)  # the trace shows while the answer is written
        if prepared.early:
            final = prepared.early
        else:
            out = {}
            try:
                yield from attempt(prepared, out)
                text = "".join(out["parts"])
                if not is_miss(text):
                    final = finish(prepared, text, out["model"])
                else:
                    first_model = out["model"]
                    wider = widen(prepared)
                    final = None
                    if wider is not None:
                        yield event("look", {"passages": len(wider.info.passages)})
                        yield event("retrieval", wider.info)
                        try:
                            yield from attempt(wider, out)
                            text = "".join(out["parts"])
                            final = (not_found(wider, out["model"]) if is_miss(text)
                                     else finish(wider, text, out["model"]))
                        except (LLMQuotaError, LLMUnavailableError):
                            if out.get("shown"):
                                raise
                    final = final or not_found(prepared, first_model)
            except (LLMQuotaError, LLMUnavailableError) as e:
                if out.get("shown"):  # text already shown; say it stopped instead of swapping in passages
                    yield event("error", {"error": e.message, "type": type(e).__name__})
                    return
                final = passages_only(prepared, e)
            except VisionaryXError as e:
                yield event("error", {"error": e.message, "type": type(e).__name__})
                return
        final.saved = save_turn(chat_session, request.question, final.answer,
                                final.model if final.kind == "answer" else None, _kept(final))
        yield event("done", final)
    return sse(events())
