import base64
import uuid
from dataclasses import asdict, dataclass
from datetime import UTC, datetime
from functools import lru_cache

from postgrest import SyncPostgrestClient
from postgrest.constants import DEFAULT_POSTGREST_CLIENT_HEADERS

from config.logger import setup_logger
from config.settings import get_settings

logger = setup_logger("visionaryx.storage")

# Seconds for any Supabase request; a stuck database call fails instead of hanging.
SUPABASE_TIMEOUT = 15


def _get_client() -> SyncPostgrestClient:
    """Supabase's REST API, called directly because supabase-py 2.7 rejects the new
    sb_secret_ keys and always sends the key as a Bearer token. New keys must go in
    the apikey header only; legacy JWT keys also go in Authorization, as before."""
    settings = get_settings()  # reads backend/.env too, unlike os.environ
    key, url = settings.supabase_service_key, settings.supabase_url
    if not key or not url:
        raise RuntimeError("SUPABASE_URL and SUPABASE_SERVICE_KEY must be set (see backend/.env.example).")
    return _client_for(url, key)


@lru_cache
def _client_for(url: str, key: str) -> SyncPostgrestClient:
    """One client (and connection pool) per URL and key, shared across threads."""
    headers = {**DEFAULT_POSTGREST_CLIENT_HEADERS, "apikey": key}
    if not key.startswith("sb_"):
        headers["Authorization"] = f"Bearer {key}"
    return SyncPostgrestClient(f"{url}/rest/v1", headers=headers, timeout=SUPABASE_TIMEOUT)

TABLE = "sessions"


def _now() -> str:
    """UTC with a fixed format, so the text column still sorts by time. Older rows
    without an offset were written in UTC too (Render runs in UTC)."""
    return datetime.now(UTC).isoformat(timespec="microseconds")


@dataclass
class ChatSession:
    id: str
    title: str
    mode: str
    created_at: str
    updated_at: str
    messages: list[dict]
    session_id: str | None = None
    documents: list[str] | None = None
    owner_id: str | None = None


# Every read and write below is scoped to owner_id (SHA-256 of the browser's X-Client-Id).
# A row owned by someone else behaves exactly like a missing row.

def create_chat_session(owner_id: str, mode: str = "chat", title: str = "New chat") -> ChatSession:
    session = ChatSession(
        id=str(uuid.uuid4()), title=title, mode=mode,
        created_at=_now(),
        updated_at=_now(),
        messages=[], session_id=None, documents=[], owner_id=owner_id,
    )
    _get_client().table(TABLE).insert(asdict(session)).execute()
    logger.info(f"Created session: {session.id} | mode={mode}")
    return session


def load_session(session_id: str, owner_id: str) -> ChatSession | None:
    res = _get_client().table(TABLE).select("*").eq("id", session_id).eq("owner_id", owner_id).execute()
    if not res.data:
        return None
    return ChatSession(**res.data[0])


def list_sessions(owner_id: str) -> list[dict]:
    res = _get_client().table(TABLE).select(
        "id,title,mode,created_at,updated_at,documents,messages"
    ).eq("owner_id", owner_id).order("updated_at", desc=True).execute()
    return [{
        "id": r["id"], "title": r["title"], "mode": r["mode"],
        "created_at": r["created_at"], "updated_at": r["updated_at"],
        "message_count": len(r.get("messages") or []), "documents": r.get("documents") or [],
    } for r in res.data]


# The two writers below take the session the route already loaded for its ownership
# check, so a turn costs one read and one write instead of two reads and a write.

def append_turn(session: ChatSession, question: str, answer: str, model: str | None = None,
                extra: dict | None = None) -> ChatSession:
    session.messages.append({"role": "user", "content": question})
    # The model (and, for documents, the sources and trace) are kept with the answer
    # so a restored conversation still shows them.
    session.messages.append({"role": "assistant", "content": answer,
                             **({"model": model} if model else {}), **(extra or {})})
    session.updated_at = _now()
    if len(session.messages) == 2 and session.title == "New chat":
        first = next((m["content"] for m in session.messages if m["role"] == "user"), "")
        session.title = first[:50] + ("..." if len(first) > 50 else "")
    _get_client().table(TABLE).update({
        "messages": session.messages,
        "title": session.title,
        "updated_at": session.updated_at,
    }).eq("id", session.id).eq("owner_id", session.owner_id).execute()
    return session


def update_session_pdf(session: ChatSession, pdf_session_id: str, filenames: list[str]):
    title = filenames[0] if filenames and session.title == "New chat" else session.title
    _get_client().table(TABLE).update({
        "session_id": pdf_session_id, "documents": filenames,
        "title": title, "updated_at": _now(),
    }).eq("id", session.id).eq("owner_id", session.owner_id).execute()
    logger.info(f"Linked PDF session {pdf_session_id} -> chat {session.id}")


def delete_session(session_id: str, owner_id: str) -> bool:
    session = load_session(session_id, owner_id)
    if not session:
        return False
    _get_client().table(TABLE).delete().eq("id", session_id).eq("owner_id", owner_id).execute()
    # The FAISS index is keyed by the PDF session id stored on the chat row, not the chat id.
    if session.session_id:
        from core.index_cache import cache
        cache.discard_index(session.session_id)
        _get_client().table("faiss_indexes").delete().eq(
            "session_id", session.session_id
        ).eq("owner_id", owner_id).execute()
    logger.info(f"Deleted session: {session_id}")
    return True


def ping_database():
    """Smallest real query: proves the key works and counts as Supabase activity."""
    _get_client().table(TABLE).select("id").limit(1).execute()


# ── FAISS persistence ─────────────────────────────────────────────────────

# The index_b64 column (name kept so no migration is needed) holds one of:
#   - the codec's JSON as plain text: written since 2.0.1, a single encoding;
#   - base64 of that JSON: written by 2.0.0;
#   - base64 of a legacy pickle: written before 2.0.0, read as data only by faiss_codec.
# Base64 never contains "{", so a value starting with "{" is always the plain JSON.

def save_faiss_index(session_id: str, owner_id: str, index_bytes: bytes):
    if not index_bytes.startswith(b"{"):
        raise ValueError("save_faiss_index expects the JSON produced by faiss_codec.dumps")
    _get_client().table("faiss_indexes").upsert({
        "session_id": session_id,
        "owner_id": owner_id,
        "index_b64": index_bytes.decode("utf-8"),
        "updated_at": _now(),
    }).execute()
    logger.info(f"FAISS index saved: {session_id}")


def load_faiss_index(session_id: str, owner_id: str) -> bytes | None:
    res = _get_client().table("faiss_indexes").select("index_b64").eq(
        "session_id", session_id
    ).eq("owner_id", owner_id).execute()
    if not res.data:
        return None
    logger.info(f"FAISS index loaded: {session_id}")
    stored: str = res.data[0]["index_b64"]
    if stored.startswith("{"):
        return stored.encode("utf-8")
    return base64.b64decode(stored)


def faiss_index_exists(session_id: str, owner_id: str) -> bool:
    res = _get_client().table("faiss_indexes").select("session_id").eq(
        "session_id", session_id
    ).eq("owner_id", owner_id).execute()
    return bool(res.data)