import hashlib
import re

from fastapi import Header, HTTPException, UploadFile

from config.logger import setup_logger
from core.exceptions import FileTooLargeError
from core.storage import ChatSession, append_turn, load_session

logger = setup_logger("visionaryx.deps")

MB = 1024 * 1024
MAX_DOCUMENTS = 5
MAX_DOCUMENT_BYTES = 10 * MB
MAX_IMAGE_BYTES = 8 * MB
# Whole-request cap checked from Content-Length before the body is parsed.
MAX_REQUEST_BYTES = MAX_DOCUMENTS * MAX_DOCUMENT_BYTES + MB


def read_capped(upload: UploadFile, max_bytes: int) -> bytes:
    """Read an upload, refusing it as soon as it passes max_bytes. Synchronous, for
    the plain-def routes (FastAPI has already spooled the body to a temp file)."""
    upload.file.seek(0)
    data = upload.file.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise FileTooLargeError(f"{upload.filename} is larger than {max_bytes // MB} MB.")
    return data

_CLIENT_ID = re.compile(r"[A-Za-z0-9_-]{16,64}")


def owner_id(x_client_id: str | None = Header(None)) -> str:
    """Anonymous owner key. The browser generates a random id once, keeps it in
    localStorage and sends it on every call; sessions are only visible to that id.
    Only its SHA-256 is stored, so a database leak does not hand out working ids."""
    if not x_client_id or not _CLIENT_ID.fullmatch(x_client_id):
        raise HTTPException(status_code=400, detail="Missing or invalid X-Client-Id header.")
    return hashlib.sha256(x_client_id.encode()).hexdigest()


def owned_session(chat_session_id: str | None, owner: str) -> ChatSession | None:
    """The caller's chat session, or None when no id was given. Someone else's
    session is a 404, checked before any model call so a bad id costs no quota."""
    if not chat_session_id:
        return None
    session = load_session(chat_session_id, owner)
    if not session:
        raise HTTPException(status_code=404, detail=f"Session '{chat_session_id}' not found.")
    return session


class _Unreachable:
    """The history could not be checked because storage is down. The question is still
    answered; the turn just isn't saved, and the response says so."""

    def __repr__(self) -> str:
        return "UNREACHABLE"


UNREACHABLE = _Unreachable()


def lookup_session(chat_session_id: str | None, owner: str) -> ChatSession | _Unreachable | None:
    """Like owned_session, but a storage outage gives UNREACHABLE instead of an error,
    so the answer is not lost to it. A wrong or foreign id is still a 404."""
    try:
        return owned_session(chat_session_id, owner)
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Could not load chat session {chat_session_id}; answering without saving: {e}")
        return UNREACHABLE


def save_turn(session, question: str, answer: str, model: str | None, extra: dict | None = None) -> bool:
    """Best-effort: a failed save never costs the visitor the answer already paid for."""
    if session is None or session is UNREACHABLE:
        return False
    try:
        append_turn(session, question, answer, model, extra)
        return True
    except Exception as e:
        logger.error(f"Could not save turn to session {session.id}: {e}")
        return False
