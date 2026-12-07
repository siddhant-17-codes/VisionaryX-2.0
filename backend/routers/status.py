"""One cheap call that tells the page how each free service is doing, for the
status block in the footer and the workspace sidebar."""
import threading
import time
from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel

from config.logger import setup_logger
from core.storage import ping_database
from services.gemini_service import ai_limited_since
from services.image_service import pause_status

router = APIRouter(prefix="/api", tags=["system"])
logger = setup_logger("visionaryx.status")

DATABASE_CHECK_TTL = 60  # seconds: visitors share one check, and Supabase still sees regular use
_db_checked_at: float | None = None  # None: never checked
_db_ok = True
_db_lock = threading.Lock()


class AIStatus(BaseModel):
    state: Literal["ok", "limited"]
    since: str | None = None  # when every model last ran out of quota


class ImageStatus(BaseModel):
    state: Literal["ok", "paused"]
    resumes_at: str | None = None


class StatusResponse(BaseModel):
    server: Literal["ok"] = "ok"
    history: Literal["ok", "unreachable"]
    ai: AIStatus
    images: ImageStatus


def _database_ok() -> bool:
    global _db_checked_at, _db_ok
    with _db_lock:
        if _db_checked_at is not None and time.monotonic() - _db_checked_at < DATABASE_CHECK_TTL:
            return _db_ok
        try:
            ping_database()
            _db_ok = True
        except Exception as e:
            logger.error(f"Status: database unreachable: {e}")
            _db_ok = False
        _db_checked_at = time.monotonic()
        return _db_ok


def reset_status_cache() -> None:
    """Tests only."""
    global _db_checked_at
    _db_checked_at = None


@router.get("/status", response_model=StatusResponse)
def status():
    limited = ai_limited_since()
    paused = pause_status()
    return StatusResponse(
        history="ok" if _database_ok() else "unreachable",
        ai=AIStatus(state="limited", since=limited.isoformat()) if limited else AIStatus(state="ok"),
        images=ImageStatus(state="paused", resumes_at=paused.isoformat()) if paused else ImageStatus(state="ok"),
    )
