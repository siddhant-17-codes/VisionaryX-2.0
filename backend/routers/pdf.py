import uuid

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel

from config.logger import setup_logger
from core.exceptions import FileTooLargeError, LLMQuotaError, LLMUnavailableError, VisionaryXError
from core.rate_limit import gemini_limit, upload_limit
from core.storage import update_session_pdf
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
from services.rag_service import finish, passages_only, prepare_query, process_files, query_documents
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
    owner: str = Depends(owner_id),
):
    if not files:
        raise HTTPException(status_code=400, detail="No files uploaded.")
    if len(files) > MAX_DOCUMENTS:
        raise FileTooLargeError(f"Upload at most {MAX_DOCUMENTS} files at a time.")
    chat_session = lookup_session(chat_session_id, owner)

    file_data, unsupported = [], []
    for f in files:
        if _extension(f.filename) not in SUPPORTED_EXTENSIONS:
            unsupported.append(SkippedFileOut(
                filename=f.filename,
                reason="Only PDF and Word (.docx) files can be read. Save older .doc files as .docx first."))
            continue
        file_data.append((read_capped(f, MAX_DOCUMENT_BYTES), f.filename))
    if not file_data:
        raise HTTPException(status_code=400, detail=f"Unsupported file: {files[0].filename}. Upload PDF or DOCX only.")

    session_id = str(uuid.uuid4())
    result = process_files(session_id, owner, file_data)

    linked = chat_session is None
    if chat_session not in (None, UNREACHABLE):
        try:
            update_session_pdf(chat_session, session_id, result.indexed)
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
        files=result.indexed,
        skipped=unsupported + [SkippedFileOut(filename=s.filename, reason=s.reason) for s in result.skipped],
        saved=result.persisted and linked,
    )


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

    def events():
        yield event("retrieval", prepared.info)  # the trace shows while the answer is written
        if prepared.early:
            final = prepared.early
        else:
            parts = []
            try:
                model, pieces = stream_query_with_context(request.question, prepared.context, request.history)
                yield event("model", {"model": model})
                for piece in pieces:
                    parts.append(piece)
                    yield event("delta", {"text": piece})
                final = finish(prepared, "".join(parts), model)
            except (LLMQuotaError, LLMUnavailableError) as e:
                if parts:  # text already shown; say it stopped instead of swapping in passages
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
