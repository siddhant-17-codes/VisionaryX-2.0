"""Hybrid search, numbered citations and the RAG feature's behaviour when a free
service (Supabase, the embedding quota, every chat model) is unavailable."""
from types import SimpleNamespace

import pytest

from tests.conftest import OWNER_HASH, FakeGemini, api_error, fixture_bytes

PDF = "application/pdf"


def ask(client, uploaded_pdf, question="What was the total apple harvest in 2025?", **extra):
    return client.post("/api/pdf/query", json={
        "session_id": uploaded_pdf.session_id, "question": question,
        "chat_session_id": uploaded_pdf.chat_id, **extra})


# ── Keyword search ───────────────────────────────────────────────────────────

def test_tokenizer_keeps_figures_whole_and_drops_filler():
    from core.keyword_index import tokenize
    assert tokenize("What is the budget? 600,000 credits, 2.9 million.") == [
        "budget", "600000", "credits", "2.9", "million"]


def test_keyword_index_finds_exact_terms():
    from core.keyword_index import KeywordIndex
    index = KeywordIndex(["The treasurer is Mira Okafor.", "Apples are stored at 2 °C.", "Pears ripen late."])
    assert index.search("Who is Okafor?", k=3)[0][0] == 0
    assert index.search("nothing matches this", k=3) == []


# ── Fusion ───────────────────────────────────────────────────────────────────

def _indexed(texts):
    from langchain.schema import Document
    from langchain_community.vectorstores import FAISS
    from langchain_core.embeddings import DeterministicFakeEmbedding

    from core.vector_store import _indexed as make
    docs = [Document(page_content=t, metadata={"source": "f.pdf", "page": i + 1}) for i, t in enumerate(texts)]
    return make(FAISS.from_documents(docs, DeterministicFakeEmbedding(size=64)))


def test_passage_found_by_both_searches_ranks_first(monkeypatch):
    from services import retrieval
    indexed = _indexed(["alpha budget line", "beta schedule", "gamma purpose", "delta minutes"])
    # Meaning search ranks passage 0 second; keyword search ranks it first. Fused, it wins.
    monkeypatch.setattr(retrieval, "_meaning_search", lambda *_: [(1, 0.5), (0, 0.6), (2, 0.9)])
    found = retrieval.retrieve(indexed, "budget")
    assert found.mode == "hybrid"
    assert found.passages[0].doc.page_content == "alpha budget line"
    assert found.passages[0].match == "both"
    assert found.passages[0].strength == 1.0 or found.passages[0].strength > found.passages[1].strength


def test_top_keyword_match_is_kept_even_when_far_in_meaning(monkeypatch):
    from services import retrieval
    indexed = _indexed(["Invoice INV-2291 was paid", "general text one", "general text two"])
    # By meaning the invoice passage is far away (distance 1.9 vs best 0.4).
    monkeypatch.setattr(retrieval, "_meaning_search", lambda *_: [(1, 0.4), (2, 0.45), (0, 1.9)])
    found = retrieval.retrieve(indexed, "INV-2291")
    invoice = next(p for p in found.passages if "INV" in p.doc.page_content)
    assert invoice.kept and invoice.match == "both"


# ── Numbered citations ───────────────────────────────────────────────────────

def test_context_is_numbered_and_answer_markers_set_cited(client, uploaded_pdf, gemini):
    gemini.answer = "The harvest was large. [1]"
    body = ask(client, uploaded_pdf).json()
    assert "[1] (" in gemini.prompts[-1]
    numbers = [c["number"] for c in body["citations"]]
    assert numbers == list(range(1, len(numbers) + 1))
    assert [c["cited"] for c in body["citations"]] == [n == 1 for n in numbers]
    assert body["citations"][0]["chunk"].strip() and not body["citations"][0]["chunk"].endswith("...")


def test_answer_without_markers_counts_every_passage_as_cited(client, uploaded_pdf, gemini):
    gemini.answer = "Plain answer without numbers."
    body = ask(client, uploaded_pdf).json()
    assert body["citations"] and all(c["cited"] for c in body["citations"])


def test_not_in_documents_answer_cites_nothing(client, uploaded_pdf, gemini):
    from services.gemini_service import NOT_IN_DOCUMENTS
    gemini.answer = NOT_IN_DOCUMENTS
    body = ask(client, uploaded_pdf).json()
    assert not any(c["cited"] for c in body["citations"])


def test_markers_for_unknown_numbers_are_ignored():
    from services.rag_service import cited_numbers
    assert cited_numbers("A [1]. B [2, 9]. C [3;1]", {1, 2, 3}) == {1, 2, 3}
    assert cited_numbers("See [7].", {1, 2}) == set()


def test_retrieval_trace_lists_every_passage_read(client, uploaded_pdf):
    info = ask(client, uploaded_pdf).json()["retrieval"]
    assert info["mode"] == "hybrid"
    assert 1 <= len(info["passages"]) <= 5
    for row in info["passages"]:
        assert row["match"] in {"both", "meaning", "words"} and 0 <= row["strength"] <= 1
        assert (row["number"] is not None) == row["kept"]


def test_short_follow_up_searches_with_the_previous_question(client, uploaded_pdf, monkeypatch):
    import services.rag_service
    seen = []
    real = services.rag_service.retrieve
    monkeypatch.setattr(services.rag_service, "retrieve", lambda idx, q: seen.append(q) or real(idx, q))
    history = [{"role": "user", "content": "How many tonnes of apples were harvested?"},
               {"role": "assistant", "content": "A lot."}]
    ask(client, uploaded_pdf, question="And pears?", history=history)
    assert seen[-1] == "How many tonnes of apples were harvested?\nAnd pears?"


# ── Every model out of quota: passages only ──────────────────────────────────

def test_all_models_out_of_quota_returns_passages_with_reset_time(client, uploaded_pdf, use_chain):
    primary, fallback = FakeGemini(), FakeGemini()
    primary.error = fallback.error = api_error(429, "RESOURCE_EXHAUSTED", "quota")
    use_chain(primary, fallback)
    res = ask(client, uploaded_pdf)
    assert res.status_code == 200
    body = res.json()
    assert body["kind"] == "passages" and body["citations"] and body["model"] is None
    assert body["resumes_at"]


def test_chat_quota_error_tells_the_browser_when_it_resets(client, gemini):
    gemini.error = api_error(429, "RESOURCE_EXHAUSTED", "quota")
    res = client.post("/api/chat", json={"message": "hi"})
    assert res.status_code == 429
    assert 60 <= res.json()["retry_after"] <= 24 * 3600
    assert res.headers["Retry-After"] == str(res.json()["retry_after"])


def test_gemini_reset_is_next_pacific_midnight():
    from datetime import UTC, datetime

    from core.exceptions import seconds_until_gemini_reset
    # 07:30 UTC on 7 Dec is 23:30 PST on 6 Dec: half an hour to go.
    assert seconds_until_gemini_reset(datetime(2026, 12, 7, 7, 30, tzinfo=UTC)) == 1800


def test_browser_can_read_retry_after_cross_origin(client):
    res = client.options("/api/chat", headers={"Origin": "http://localhost:5173",
                                               "Access-Control-Request-Method": "POST"})
    assert res.status_code == 200
    res = client.post("/api/chat", json={"message": ""}, headers={"Origin": "http://localhost:5173"})
    assert "retry-after" in res.headers.get("access-control-expose-headers", "").lower()


# ── Supabase unreachable ─────────────────────────────────────────────────────

class _Down:
    def table(self, _name):
        raise ConnectionError("database unreachable")


def test_follow_up_questions_need_no_database(client, uploaded_pdf, monkeypatch):
    import core.storage
    monkeypatch.setattr(core.storage, "_get_client", lambda: _Down())
    res = client.post("/api/pdf/query", json={"session_id": uploaded_pdf.session_id, "question": "harvest"})
    assert res.status_code == 200 and res.json()["citations"]


def test_answer_is_returned_unsaved_when_history_is_down(client, uploaded_pdf, monkeypatch, gemini):
    import core.storage
    monkeypatch.setattr(core.storage, "_get_client", lambda: _Down())
    res = ask(client, uploaded_pdf)
    assert res.status_code == 200
    assert res.json()["answer"] == gemini.answer and res.json()["saved"] is False


def test_chat_answer_survives_a_failed_save(client, monkeypatch, gemini):
    sid = client.post("/api/sessions", json={"mode": "chat"}).json()["id"]
    import routers.deps

    def broken(*_a, **_k):
        raise ConnectionError("write failed")
    monkeypatch.setattr(routers.deps, "append_turn", broken)
    res = client.post("/api/chat", json={"message": "hi", "chat_session_id": sid})
    assert res.status_code == 200
    assert res.json() == {"reply": gemini.answer, "model": "fake-primary", "saved": False}


def test_saved_answers_say_so(client, uploaded_pdf):
    assert ask(client, uploaded_pdf).json()["saved"] is True


def test_uncached_index_with_database_down_is_a_503_not_a_404(client, uploaded_pdf, monkeypatch):
    import core.storage
    from core.index_cache import cache
    cache.clear()
    monkeypatch.setattr(core.storage, "_get_client", lambda: _Down())
    res = client.post("/api/pdf/query", json={"session_id": uploaded_pdf.session_id, "question": "harvest"})
    assert res.status_code == 503
    assert res.json()["type"] == "StorageUnavailableError"


def test_upload_works_in_memory_when_the_index_cannot_be_saved(client, monkeypatch):
    import core.vector_store

    def broken(*_a, **_k):
        raise ConnectionError("database unreachable")
    monkeypatch.setattr(core.vector_store, "save_faiss_index", broken)
    res = client.post("/api/pdf/upload", files=[
        ("files", ("lumen_ridge_report.pdf", fixture_bytes("lumen_ridge_report.pdf"), PDF))])
    assert res.status_code == 200 and res.json()["saved"] is False
    sid = res.json()["session_id"]
    assert client.post("/api/pdf/query", json={"session_id": sid, "question": "harvest"}).status_code == 200


def test_index_is_reloaded_from_the_database_after_a_restart(client, uploaded_pdf):
    from core.index_cache import cache
    cache.clear()  # a restart empties memory
    assert ask(client, uploaded_pdf).status_code == 200
    assert len(cache) == 1


def test_deleting_a_chat_forgets_its_cached_index(client, uploaded_pdf):
    from core.index_cache import cache
    assert cache.get((uploaded_pdf.session_id, OWNER_HASH)) is not None
    client.delete(f"/api/sessions/{uploaded_pdf.chat_id}")
    assert cache.get((uploaded_pdf.session_id, OWNER_HASH)) is None


def test_cache_drops_the_least_recently_used():
    from core.index_cache import IndexCache
    c = IndexCache(max_entries=2)
    for key in ("a", "b"):
        c.put((key, "o"), SimpleNamespace())
    c.get(("a", "o"))
    c.put(("c", "o"), SimpleNamespace())
    assert c.get(("b", "o")) is None and c.get(("a", "o")) is not None


# ── Uploads with some unreadable files ───────────────────────────────────────

def test_unreadable_files_are_skipped_not_fatal(client):
    res = client.post("/api/pdf/upload", files=[
        ("files", ("lumen_ridge_report.pdf", fixture_bytes("lumen_ridge_report.pdf"), PDF)),
        ("files", ("scan.pdf", fixture_bytes("scanned_page.pdf"), PDF)),
        ("files", ("old.doc", b"\xd0\xcf\x11\xe0", "application/msword")),
    ])
    assert res.status_code == 200
    body = res.json()
    assert body["files"] == ["lumen_ridge_report.pdf"] and body["files_processed"] == 1
    reasons = {s["filename"]: s["reason"] for s in body["skipped"]}
    assert set(reasons) == {"scan.pdf", "old.doc"}
    assert "scanned" in reasons["scan.pdf"] and ".docx" in reasons["old.doc"]


# ── Embedding retries during upload ──────────────────────────────────────────

def test_document_embedding_retries_a_rate_limited_batch(monkeypatch):
    import core.embeddings
    calls = []

    class Models:
        def embed_content(self, model, contents, config):
            calls.append(len(contents))
            if len(calls) == 1:
                raise api_error(429, "RESOURCE_EXHAUSTED")
            return SimpleNamespace(embeddings=[SimpleNamespace(values=[0.1]) for _ in contents])
    monkeypatch.setattr(core.embeddings, "get_client", lambda: SimpleNamespace(models=Models()))
    monkeypatch.setattr(core.embeddings.time, "sleep", lambda _s: None)
    assert core.embeddings.GeminiEmbeddings().embed_documents(["a", "b"]) == [[0.1], [0.1]]
    assert calls == [2, 2]


def test_question_embedding_is_not_retried(monkeypatch):
    import core.embeddings
    calls = []

    class Models:
        def embed_content(self, model, contents, config):
            calls.append(1)
            raise api_error(429, "RESOURCE_EXHAUSTED")
    monkeypatch.setattr(core.embeddings, "get_client", lambda: SimpleNamespace(models=Models()))
    from google.genai import errors
    with pytest.raises(errors.APIError):
        core.embeddings.GeminiEmbeddings().embed_query("q")
    assert calls == [1]
