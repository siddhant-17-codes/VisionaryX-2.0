from fastapi import APIRouter, Depends
from pydantic import BaseModel

from config.logger import setup_logger
from core.exceptions import VisionaryXError
from core.rate_limit import gemini_limit
from models.schemas import ChatResponse, History, SessionRef, UserText
from routers.deps import lookup_session, owner_id, save_turn
from routers.streaming import event, sse
from services.gemini_service import chat, stream_chat

router = APIRouter(prefix="/api/chat", tags=["chat"])
logger = setup_logger("visionaryx.chat_router")


class PersistentChatRequest(BaseModel):
    message: UserText
    history: History = []
    chat_session_id: SessionRef | None = None


@router.post("", response_model=ChatResponse, dependencies=[Depends(gemini_limit)])
def send_message(request: PersistentChatRequest, owner: str = Depends(owner_id)):
    session = lookup_session(request.chat_session_id, owner)
    generated = chat(request.message, request.history)
    saved = save_turn(session, request.message, generated.text, generated.model)
    return ChatResponse(reply=generated.text, model=generated.model, saved=saved)


@router.post("/stream", dependencies=[Depends(gemini_limit)])
def stream_message(request: PersistentChatRequest, owner: str = Depends(owner_id)):
    session = lookup_session(request.chat_session_id, owner)
    model, pieces = stream_chat(request.message, request.history)  # failures to start are plain JSON errors

    def events():
        yield event("model", {"model": model})
        parts = []
        try:
            for piece in pieces:
                parts.append(piece)
                yield event("delta", {"text": piece})
        except VisionaryXError as e:
            logger.error(f"Chat stream broke off: {e.message}")
            yield event("error", {"error": e.message, "type": type(e).__name__})
            return
        reply = "".join(parts)
        saved = save_turn(session, request.message, reply, model)
        yield event("done", ChatResponse(reply=reply, model=model, saved=saved))
    return sse(events())
