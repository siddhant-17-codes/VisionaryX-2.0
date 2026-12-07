from fastapi import APIRouter, Depends
from pydantic import BaseModel

from config.logger import setup_logger
from core.rate_limit import gemini_limit
from models.schemas import ChatResponse, History, SessionRef, UserText
from routers.deps import lookup_session, owner_id, save_turn
from services.gemini_service import chat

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
