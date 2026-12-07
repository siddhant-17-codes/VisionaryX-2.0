"""The "Try it with sample files" button.

The two fictional Lumen Ridge files are indexed once, under a fixed id that no
browser owns, and every visitor gets their own copy of that index. Opening the
samples costs no embedding quota and no wait, however many people click it.
"""
import threading
import uuid
from pathlib import Path

from config.logger import setup_logger
from core import faiss_codec
from core.index_cache import cache
from core.storage import save_faiss_index
from core.vector_store import load_indexed_documents
from services.rag_service import process_files

logger = setup_logger("visionaryx.samples")

SAMPLES_DIR = Path(__file__).resolve().parent.parent / "samples"
SAMPLE_FILES = ["lumen_ridge_annual_report_2025.pdf", "lumen_ridge_cold_storage_plan.docx"]
# Bump the version when the sample files change, so a stale index is never reused.
SAMPLE_INDEX_ID = "sample-lumen-ridge-v1"
SAMPLE_OWNER = "visionaryx-samples"  # not a SHA-256, so it can never equal a visitor's owner id
SAMPLE_QUESTIONS = [
    "When will the new cold-storage building open, and what will it cost?",
    "What were revenue and operating costs in 2025?",
    "How much did the apple harvest grow compared with 2024?",
]

_build_lock = threading.Lock()


def _sample_index():
    indexed = load_indexed_documents(SAMPLE_INDEX_ID, SAMPLE_OWNER)
    if indexed is not None:
        return indexed
    with _build_lock:  # two first visitors at once build it only once
        indexed = load_indexed_documents(SAMPLE_INDEX_ID, SAMPLE_OWNER)
        if indexed is None:
            logger.info("Building the shared sample index (one time)")
            files = [((SAMPLES_DIR / name).read_bytes(), name) for name in SAMPLE_FILES]
            process_files(SAMPLE_INDEX_ID, SAMPLE_OWNER, files)
            indexed = load_indexed_documents(SAMPLE_INDEX_ID, SAMPLE_OWNER)
    return indexed


def open_samples(owner_id: str) -> tuple[str, bool]:
    """A new index id for this visitor, holding the sample files. Returns (id, saved)."""
    indexed = _sample_index()
    session_id = str(uuid.uuid4())
    cache.put((session_id, owner_id), indexed)  # read-only, so sharing the object is safe
    try:
        save_faiss_index(session_id, owner_id, faiss_codec.dumps(indexed.store))
        return session_id, True
    except Exception as e:
        logger.error(f"Could not save the visitor's sample index {session_id}: {e}")
        return session_id, False
