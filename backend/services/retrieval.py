"""Finding the passages an answer is built from.

Two searches run over the same passages and are merged with reciprocal rank fusion
(RRF): FAISS finds passages by meaning (Gemini embeddings), BM25 by exact words. RRF
only uses each passage's rank in each list, so the two incompatible score scales (L2
distance and BM25 points) are never compared directly.

If the question cannot be embedded (embedding quota used up, timeout, model down),
search continues on keywords alone instead of failing.
"""
from dataclasses import dataclass

from config.logger import setup_logger
from core.exceptions import LLMQuotaError, LLMUnavailableError, UpstreamTimeoutError
from core.index_cache import IndexedDocuments
from services.gemini_service import classify_google_error

logger = setup_logger("visionaryx.retrieval")

K_EACH = 8             # candidates taken from each search
K_FINAL = 5            # passages considered for the answer
RRF_K = 60             # the usual RRF constant; damps the gap between rank 1 and rank 2
DISTANCE_SLACK = 1.4   # a meaning match is kept if within 40% of the best distance
DISTANCE_CAP = 2.0     # ...and never if further than this
KEYWORD_KEEP = 2       # the top keyword matches are kept even when far in meaning
MAX_RRF = 2 / (RRF_K + 1)  # first in both lists


def adaptive_threshold(distances: list[float]) -> float:
    """FAISS L2 distances, lower is closer: accept within 40% of the best, capped at 2.0."""
    if not distances:
        return DISTANCE_CAP
    return min(min(distances) * DISTANCE_SLACK, DISTANCE_CAP)


@dataclass
class Passage:
    doc: object
    rrf: float = 0.0
    vector_rank: int | None = None
    distance: float | None = None
    keyword_rank: int | None = None
    kept: bool = False

    @property
    def match(self) -> str:
        if self.vector_rank is not None and self.keyword_rank is not None:
            return "both"
        return "meaning" if self.vector_rank is not None else "words"

    @property
    def strength(self) -> float:
        """0 to 1: how highly both searches ranked it. Drives the bars in the UI."""
        return round(min(self.rrf / MAX_RRF, 1.0), 3)


@dataclass
class Retrieval:
    passages: list[Passage]   # best first, at most K_FINAL
    mode: str                 # "hybrid", or "keywords" when the question could not be embedded
    threshold: float | None   # the distance cut-off used, None in keyword mode

    @property
    def kept(self) -> list[Passage]:
        return [p for p in self.passages if p.kept]


def _meaning_search(indexed: IndexedDocuments, query: str, k: int) -> list[tuple[int, float]] | None:
    """(position, distance) pairs, or None when embedding the question is not possible now."""
    positions = {id(doc): i for i, doc in enumerate(indexed.docs)}
    try:
        results = indexed.store.similarity_search_with_score(query, k=k)  # embeds the question
    except Exception as e:
        typed = classify_google_error(e)
        if isinstance(typed, (LLMQuotaError, LLMUnavailableError, UpstreamTimeoutError)):
            logger.warning(f"Question embedding unavailable ({type(typed).__name__}); searching by keywords only")
            return None
        if typed is not None:
            raise typed from e
        raise
    pairs = []
    for doc, distance in results:
        position = positions.get(id(doc))
        if position is None:  # a store whose docstore returns copies: match on content
            position = next((i for i, d in enumerate(indexed.docs)
                             if d.page_content == doc.page_content and d.metadata == doc.metadata), None)
        if position is not None:
            pairs.append((position, float(distance)))
    return pairs


def retrieve(indexed: IndexedDocuments, query: str, k_each: int = K_EACH, k_final: int = K_FINAL,
             keep_all: bool = False) -> Retrieval:
    """keep_all: the "second look" after a miss, which sends every candidate to the model."""
    k = min(k_each, len(indexed.docs))
    if k == 0:
        return Retrieval(passages=[], mode="hybrid", threshold=None)

    meaning = _meaning_search(indexed, query, k)
    words = indexed.keywords.search(query, k)
    mode = "keywords" if meaning is None else "hybrid"

    passages: dict[int, Passage] = {}
    for rank, (position, distance) in enumerate(meaning or []):
        p = passages.setdefault(position, Passage(doc=indexed.docs[position]))
        p.vector_rank, p.distance = rank, distance
        p.rrf += 1 / (RRF_K + rank + 1)
    for rank, (position, _score) in enumerate(words):
        p = passages.setdefault(position, Passage(doc=indexed.docs[position]))
        p.keyword_rank = rank
        p.rrf += 1 / (RRF_K + rank + 1)

    ranked = sorted(passages.values(), key=lambda p: -p.rrf)[:k_final]

    threshold = None
    if mode == "hybrid":
        threshold = adaptive_threshold([p.distance for p in passages.values() if p.distance is not None])
        for p in ranked:
            close_in_meaning = p.distance is not None and p.distance <= threshold
            top_on_words = p.keyword_rank is not None and p.keyword_rank < KEYWORD_KEEP
            p.kept = close_in_meaning or top_on_words
    else:
        for p in ranked:
            p.kept = p.keyword_rank is not None

    if keep_all:
        for p in ranked:
            p.kept = True
    if ranked and not any(p.kept for p in ranked):
        logger.warning("No passage passed the filters; keeping the top 2")
        for p in ranked[:2]:
            p.kept = True

    logger.info(f"Retrieval | mode={mode} | candidates={len(passages)} | kept={sum(p.kept for p in ranked)}")
    return Retrieval(passages=ranked, mode=mode, threshold=threshold)
