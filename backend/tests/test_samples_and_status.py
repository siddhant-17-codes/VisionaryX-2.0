"""The sample files button and the /api/status call behind the footer."""
from tests.conftest import FakeGemini, api_error


def test_sample_files_open_without_any_embedding_or_chat_call(client, monkeypatch, gemini):
    import services.sample_service
    builds = []
    real = services.sample_service.process_files
    monkeypatch.setattr(services.sample_service, "process_files", lambda *a: builds.append(1) or real(*a))

    first = client.post("/api/pdf/sample", json={})
    second = client.post("/api/pdf/sample", json={})
    assert first.status_code == second.status_code == 200
    assert builds == [1]  # indexed once, then shared
    body = first.json()
    assert body["files"] == services.sample_service.SAMPLE_FILES
    assert body["questions"] == services.sample_service.SAMPLE_QUESTIONS
    assert body["session_id"] != second.json()["session_id"]

    calls_before = len(gemini.prompts)
    client.post("/api/pdf/sample", json={})
    assert len(gemini.prompts) == calls_before  # no suggested-questions call either


def test_sample_answers_cite_the_sample_files(client):
    sid = client.post("/api/pdf/sample", json={}).json()["session_id"]
    res = client.post("/api/pdf/query", json={
        "session_id": sid, "question": "What is the approved budget for the cold-storage building?"})
    sources = {c["source"] for c in res.json()["citations"]}
    assert "lumen_ridge_cold_storage_plan.docx" in sources


def test_sample_links_to_the_chat_and_survives_a_restart(client, supabase):
    from core.index_cache import cache
    chat_id = client.post("/api/sessions", json={"mode": "pdf"}).json()["id"]
    body = client.post("/api/pdf/sample", json={"chat_session_id": chat_id}).json()
    assert body["saved"] is True
    assert client.get(f"/api/sessions/{chat_id}").json()["session_id"] == body["session_id"]
    cache.clear()
    res = client.post("/api/pdf/query", json={"session_id": body["session_id"], "question": "budget"})
    assert res.status_code == 200


def test_status_when_everything_works(client):
    body = client.get("/api/status").json()
    assert body == {"server": "ok", "history": "ok", "ai": {"state": "ok", "since": None},
                    "images": {"state": "ok", "resumes_at": None}}


def test_status_reports_history_down(client, monkeypatch):
    import core.storage

    class Down:
        def table(self, _):
            raise ConnectionError("down")
    monkeypatch.setattr(core.storage, "_get_client", lambda: Down())
    assert client.get("/api/status").json()["history"] == "unreachable"


def test_status_checks_the_database_at_most_once_a_minute(client, monkeypatch):
    import routers.status
    calls = []
    monkeypatch.setattr(routers.status, "ping_database", lambda: calls.append(1))
    for _ in range(5):
        client.get("/api/status")
    assert calls == [1]


def test_status_shows_ai_limited_after_every_model_hit_quota_and_clears_on_success(client, use_chain):
    primary, fallback = FakeGemini(), FakeGemini()
    primary.error = fallback.error = api_error(429, "RESOURCE_EXHAUSTED")
    use_chain(primary, fallback)
    client.post("/api/chat", json={"message": "hi"})
    assert client.get("/api/status").json()["ai"]["state"] == "limited"

    primary.error = None
    client.post("/api/chat", json={"message": "hi"})
    assert client.get("/api/status").json()["ai"]["state"] == "ok"


def test_overload_alone_does_not_count_as_limited(client, use_chain):
    primary = FakeGemini()
    primary.error = api_error(503, "UNAVAILABLE")
    use_chain(primary)
    client.post("/api/chat", json={"message": "hi"})
    assert client.get("/api/status").json()["ai"]["state"] == "ok"


def test_first_status_check_queries_the_database_even_right_after_boot(client, monkeypatch):
    """The monotonic clock can be under a minute on a freshly booted machine; the first
    check must still run instead of reusing a result that was never fetched."""
    import routers.status
    calls = []
    monkeypatch.setattr(routers.status.time, "monotonic", lambda: 5.0)
    monkeypatch.setattr(routers.status, "ping_database", lambda: calls.append(1))
    client.get("/api/status")
    assert calls == [1]
