"""Answers streamed as server-sent events."""
import json

from tests.conftest import FakeGemini, api_error


def events(res):
    out = []
    for block in res.text.strip().split("\n\n"):
        lines = dict(line.split(": ", 1) for line in block.splitlines())
        out.append((lines["event"], json.loads(lines["data"])))
    return out


def test_pdf_stream_sends_trace_then_text_then_the_full_answer(client, uploaded_pdf, gemini):
    gemini.answer = "The harvest was 1,870 tonnes. [1]"
    res = client.post("/api/pdf/query/stream", json={
        "session_id": uploaded_pdf.session_id, "question": "harvest?", "chat_session_id": uploaded_pdf.chat_id})
    assert res.status_code == 200 and res.headers["content-type"].startswith("text/event-stream")
    assert res.headers["x-accel-buffering"] == "no"
    got = events(res)
    names = [name for name, _ in got]
    assert names[0] == "retrieval" and names[1] == "model" and names[-1] == "done"
    assert "".join(d["text"] for n, d in got if n == "delta") == gemini.answer
    done = got[-1][1]
    assert done["answer"] == gemini.answer and done["saved"] is True
    assert [c["cited"] for c in done["citations"]][0] is True


def test_saved_document_answer_keeps_its_sources_and_trace(client, uploaded_pdf, gemini):
    """Reopening a conversation shows answers as they were: clickable sources, trace."""
    gemini.answer = "The harvest was 1,870 tonnes. [1]"
    done = events(client.post("/api/pdf/query/stream", json={
        "session_id": uploaded_pdf.session_id, "question": "harvest?", "chat_session_id": uploaded_pdf.chat_id}))[-1][1]
    saved = client.get(f"/api/sessions/{uploaded_pdf.chat_id}").json()["messages"][-1]
    assert saved["content"] == gemini.answer and saved["kind"] == "answer"
    assert saved["citations"] == done["citations"] and saved["citations"][0]["chunk"]
    assert saved["retrieval"] == done["retrieval"]
    assert "saved" not in saved  # bookkeeping, not part of the answer


def test_pdf_stream_quota_before_any_text_gives_passages(client, uploaded_pdf, use_chain):
    primary = FakeGemini()
    primary.error = api_error(429, "RESOURCE_EXHAUSTED")
    use_chain(primary)
    got = events(client.post("/api/pdf/query/stream", json={
        "session_id": uploaded_pdf.session_id, "question": "harvest"}))
    assert [n for n, _ in got] == ["retrieval", "done"]
    assert got[-1][1]["kind"] == "passages" and got[-1][1]["resumes_at"]


def test_pdf_stream_falls_back_to_the_next_model_before_text(client, uploaded_pdf, use_chain):
    primary, fallback = FakeGemini(), FakeGemini(answer="from lite [1]")
    primary.error = api_error(503, "UNAVAILABLE")
    use_chain(primary, fallback)
    got = events(client.post("/api/pdf/query/stream", json={
        "session_id": uploaded_pdf.session_id, "question": "harvest"}))
    assert got[1] == ("model", {"model": "fake-1"})
    assert got[-1][1]["answer"] == "from lite [1]"


def test_pdf_stream_unknown_index_is_a_plain_404(client):
    res = client.post("/api/pdf/query/stream", json={"session_id": "nope", "question": "hi"})
    assert res.status_code == 404 and res.json()["type"] == "SessionNotFoundError"


def test_chat_stream(client, gemini):
    sid = client.post("/api/sessions", json={"mode": "chat"}).json()["id"]
    got = events(client.post("/api/chat/stream", json={"message": "Hello there", "chat_session_id": sid}))
    assert got[0] == ("model", {"model": "fake-primary"})
    assert got[-1] == ("done", {"reply": gemini.answer, "model": "fake-primary", "saved": True})
    assert [m["role"] for m in client.get(f"/api/sessions/{sid}").json()["messages"]] == ["user", "assistant"]


def test_chat_stream_quota_is_a_plain_429_with_reset(client, gemini):
    gemini.error = api_error(429, "RESOURCE_EXHAUSTED")
    res = client.post("/api/chat/stream", json={"message": "hi"})
    assert res.status_code == 429 and res.json()["retry_after"] >= 60


def test_stream_is_rate_limited_with_the_other_gemini_routes(client):
    ip = {"CF-Connecting-IP": "203.0.113.9"}
    for _ in range(20):
        client.post("/api/chat/stream", json={"message": "hi"}, headers=ip)
    assert client.post("/api/chat", json={"message": "hi"}, headers=ip).status_code == 429


MISS = "This information is not available in the uploaded documents."


def _narrow_first_look(monkeypatch):
    """The first look keeps one passage, so the second look has more to read."""
    from services import rag_service
    original = rag_service.retrieve
    monkeypatch.setattr(rag_service, "retrieve",
                        lambda idx, q, *a, **kw: original(idx, q, *a, **kw) if a or kw else original(idx, q, k_final=1))


def test_a_miss_gets_a_second_wider_look_that_can_answer(client, uploaded_pdf, gemini, monkeypatch):
    _narrow_first_look(monkeypatch)
    gemini.queue = [MISS, "The total was 1,870 tonnes [2]."]
    got = events(client.post("/api/pdf/query/stream", json={
        "session_id": uploaded_pdf.session_id, "question": "total harvest?", "chat_session_id": uploaded_pdf.chat_id}))
    names = [n for n, _ in got]
    assert "look" in names and names.count("retrieval") == 2
    shown = "".join(d["text"] for n, d in got if n == "delta")
    assert MISS not in shown  # the miss was never shown and then taken back
    done = got[-1][1]
    assert done["kind"] == "answer" and done["answer"] == "The total was 1,870 tonnes [2]."
    assert [c["number"] for c in done["citations"] if c["cited"]] == [2]


def test_a_second_miss_says_so_gently_with_the_closest_passages(client, uploaded_pdf, gemini, monkeypatch):
    _narrow_first_look(monkeypatch)
    gemini.queue = [MISS, MISS]
    got = events(client.post("/api/pdf/query/stream", json={
        "session_id": uploaded_pdf.session_id, "question": "website address?"}))
    assert not [d for n, d in got if n == "delta"]
    done = got[-1][1]
    assert done["kind"] == "not_found" and "couldn’t find this in your files" in done["answer"]
    assert "not available" not in done["answer"]
    assert 1 <= len(done["citations"]) <= 3 and not any(c["cited"] for c in done["citations"])


def test_plain_route_also_takes_a_second_look(client, uploaded_pdf, gemini, monkeypatch):
    _narrow_first_look(monkeypatch)
    gemini.queue = [MISS, "Found it [1]."]
    body = client.post("/api/pdf/query", json={"session_id": uploaded_pdf.session_id, "question": "q?"}).json()
    assert body["kind"] == "answer" and body["answer"] == "Found it [1]."


def test_no_second_look_when_it_would_read_nothing_new(client, uploaded_pdf, gemini, monkeypatch):
    from services import rag_service
    original = rag_service.retrieve
    monkeypatch.setattr(rag_service, "retrieve",  # the first look already reads every passage
                        lambda idx, q, *a, **kw: original(idx, q, 16, 12, keep_all=True))
    gemini.answer = MISS
    before = len(gemini.prompts)
    body = client.post("/api/pdf/query", json={"session_id": uploaded_pdf.session_id, "question": "q?"}).json()
    assert body["kind"] == "not_found"
    assert len(gemini.prompts) - before == 1
