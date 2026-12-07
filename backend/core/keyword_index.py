"""Keyword (BM25) search over the same passages as the FAISS index.

Embeddings find passages that mean the same thing; BM25 finds passages that use the
same words. Exact names, codes and figures ("600,000 credits", "Form 17") are where
embeddings are weakest, so services/retrieval.py merges the two. BM25 needs no API
call, so search keeps working when the embedding quota is used up.
"""
import re

from rank_bm25 import BM25Okapi

# Words and numbers; "600,000" and "2.9" stay one token.
_TOKEN = re.compile(r"[a-z0-9]+(?:[.,][0-9]+)*")
_STOPWORDS = frozenset(
    "a an and are as at be been but by can could did do does for from had has have how i in is it its "
    "me my of on or our so than that the their them then there these they this to was we were what when "
    "where which who why will with would you your".split()
)


def tokenize(text: str) -> list[str]:
    tokens = []
    for token in _TOKEN.findall(text.lower()):
        token = token.replace(",", "")  # "600,000" matches "600000"
        if token not in _STOPWORDS:
            tokens.append(token)
    return tokens


class KeywordIndex:
    def __init__(self, texts: list[str]):
        # An empty token list would make BM25's average length zero, so stand in a placeholder.
        corpus = [tokenize(text) or ["_"] for text in texts]
        self._bm25 = BM25Okapi(corpus) if corpus else None

    def search(self, query: str, k: int) -> list[tuple[int, float]]:
        """(position, score) of the k best passages, best first; only passages sharing a word."""
        terms = tokenize(query)
        if not terms or self._bm25 is None:
            return []
        scores = self._bm25.get_scores(terms)
        ranked = sorted(((i, float(s)) for i, s in enumerate(scores) if s > 0), key=lambda pair: -pair[1])
        return ranked[:k]
