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
