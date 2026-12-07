from langchain_community.vectorstores import FAISS

from config.logger import setup_logger
from core import faiss_codec
from core.chunker import Chunk
from core.exceptions import StorageUnavailableError
from core.index_cache import IndexedDocuments, cache
from core.keyword_index import KeywordIndex
from core.storage import faiss_index_exists, load_faiss_index, save_faiss_index

logger = setup_logger("visionaryx.vector_store")


def _get_embeddings():
    from core.embeddings import get_embeddings
    return get_embeddings()


def _indexed(store: FAISS, persisted: bool = True) -> IndexedDocuments:
    """The FAISS store plus a keyword index over the same passages, in the same order."""
    docs = [store.docstore.search(store.index_to_docstore_id[i]) for i in range(store.index.ntotal)]
    return IndexedDocuments(store=store, keywords=KeywordIndex([d.page_content for d in docs]),
                            docs=docs, persisted=persisted)


def build_vector_store(session_id: str, owner_id: str, files: list[tuple[str, list[Chunk]]],
                       base: IndexedDocuments | None = None) -> IndexedDocuments:
    """Index already-extracted chunks: (filename, chunks) per file. With `base`, the new
    passages are added to a copy of that index (files added to a conversation); the base
    itself is never changed, since other requests may be reading it.

    The index is cached in memory first and then saved to Supabase. If the save fails
    the files can still be asked about while this server runs; `persisted` says so."""
    from langchain.schema import Document

    all_docs = []
    for filename, chunks in files:
        for chunk in chunks:
            all_docs.append(Document(
                page_content=chunk.text,
                metadata={"source": filename, "page": chunk.page, "section": chunk.section,
                          "chunk_index": chunk.chunk_index}
            ))
        logger.debug(f"Chunked {filename}: {len(chunks)} chunks")

    store = FAISS.from_documents(all_docs, _get_embeddings())
    if base is not None:
        combined = _deserialize_store(_serialize_store(base.store))  # a copy; only new passages are embedded
        combined.merge_from(store)
        store = combined
    indexed = _save_and_cache(session_id, owner_id, store)
    logger.info(f"Built FAISS index: {session_id} | {len(indexed.docs)} docs | saved={indexed.persisted}")
    return indexed


def _save_and_cache(session_id: str, owner_id: str, store: FAISS) -> IndexedDocuments:
    indexed = _indexed(store)
    try:
        save_faiss_index(session_id, owner_id, _serialize_store(store))
    except Exception as e:
        logger.error(f"Could not save FAISS index {session_id} (kept in memory only): {e}")
        indexed.persisted = False
    cache.put((session_id, owner_id), indexed)
    return indexed


def without_file(session_id: str, owner_id: str, base: IndexedDocuments, filename: str) -> IndexedDocuments:
    """A copy of `base` without one file's passages, saved under a new id. The other
    files' vectors are reused, so removing a file costs no embedding calls."""
    import faiss
    import numpy as np
    from langchain_community.docstore.in_memory import InMemoryDocstore

    keep = [i for i, d in enumerate(base.docs) if d.metadata.get("source") != filename]
    vectors = np.vstack([base.store.index.reconstruct(i) for i in keep]).astype("float32")
    index = faiss.IndexFlatL2(vectors.shape[1])
    index.add(vectors)
    ids = [str(n) for n in range(len(keep))]
    store = FAISS(embedding_function=_get_embeddings(), index=index,
                  docstore=InMemoryDocstore({ids[n]: base.docs[i] for n, i in enumerate(keep)}),
                  index_to_docstore_id=dict(enumerate(ids)))
    indexed = _save_and_cache(session_id, owner_id, store)
    logger.info(f"Removed {filename} -> {session_id} | {len(keep)} docs left | saved={indexed.persisted}")
    return indexed


def load_indexed_documents(session_id: str, owner_id: str) -> IndexedDocuments | None:
    """The caller's index from memory, else from Supabase. None if it does not exist."""
    cached = cache.get((session_id, owner_id))
    if cached is not None:
        return cached
    try:
        index_bytes = load_faiss_index(session_id, owner_id)
    except Exception as e:
        logger.error(f"Could not read FAISS index {session_id}: {e}")
        raise StorageUnavailableError() from e
    if not index_bytes:
        return None
    indexed = _indexed(_deserialize_store(index_bytes))
    cache.put((session_id, owner_id), indexed)
    logger.info(f"Loaded FAISS index from storage: {session_id}")
    return indexed


def load_vector_store(session_id: str, owner_id: str) -> FAISS:
    indexed = load_indexed_documents(session_id, owner_id)
    if indexed is None:
        raise ValueError(f"No FAISS index found for session: {session_id}")
    return indexed.store


def session_exists(session_id: str, owner_id: str) -> bool:
    return cache.get((session_id, owner_id)) is not None or faiss_index_exists(session_id, owner_id)


def _serialize_store(store: FAISS) -> bytes:
    return faiss_codec.dumps(store)


def _deserialize_store(data: bytes) -> FAISS:
    return faiss_codec.loads(data, _get_embeddings())


def indexed_files(indexed: IndexedDocuments) -> list[str]:
    """The file names in an index, in the order they were added."""
    return list(dict.fromkeys(d.metadata.get("source") for d in indexed.docs if d.metadata.get("source")))
