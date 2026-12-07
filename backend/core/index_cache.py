"""Recently used document indexes, kept in this process's memory.

Every question used to read the whole index from Supabase twice (an existence check,
then the load) and rebuild FAISS from it. With this cache a follow-up question costs
no database call, and a conversation keeps working through a short database outage.
Entries are keyed by (index id, owner), so a browser is never served another's index.
"""
import threading
from collections import OrderedDict
from dataclasses import dataclass
from typing import Any

MAX_ENTRIES = 12  # an index is a few MB; Render's free instance has 512 MB


@dataclass
class IndexedDocuments:
    store: Any         # langchain FAISS store (meaning search)
    keywords: Any      # core.keyword_index.KeywordIndex (word search)
    docs: list         # the passages, in FAISS order: docs[i] is vector i
    persisted: bool = True  # False when Supabase could not save it at upload time


class IndexCache:
    def __init__(self, max_entries: int = MAX_ENTRIES):
        self.max_entries = max_entries
        self._items: OrderedDict[tuple[str, str], IndexedDocuments] = OrderedDict()
        self._lock = threading.Lock()

    def get(self, key: tuple[str, str]) -> IndexedDocuments | None:
        with self._lock:
            item = self._items.get(key)
            if item is not None:
                self._items.move_to_end(key)
            return item

    def put(self, key: tuple[str, str], item: IndexedDocuments) -> None:
        with self._lock:
            self._items[key] = item
            self._items.move_to_end(key)
            while len(self._items) > self.max_entries:
                self._items.popitem(last=False)

    def discard_index(self, index_id: str) -> None:
        """Forget an index for every owner, e.g. after its chat was deleted."""
        with self._lock:
            for key in [k for k in self._items if k[0] == index_id]:
                del self._items[key]

    def clear(self) -> None:
        with self._lock:
            self._items.clear()

    def __len__(self) -> int:
        return len(self._items)


cache = IndexCache()
