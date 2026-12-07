from tests.conftest import OWNER, OWNER_HASH, STRANGER, fixture_bytes

PDF = "application/pdf"
DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


def test_upload_indexes_and_suggests_questions(uploaded_pdf, supabase):
    assert uploaded_pdf.files_processed == 1
    assert uploaded_pdf.questions == ["What is A?", "What is B?", "What is C?"]
    stored = supabase.db["faiss_indexes"]
    assert [row["session_id"] for row in stored] == [uploaded_pdf.session_id]


def test_upload_links_index_to_chat_session(client, uploaded_pdf):
    session = client.get(f"/api/sessions/{uploaded_pdf.chat_id}").json()
    assert session["session_id"] == uploaded_pdf.session_id
    assert session["documents"] == ["lumen_ridge_report.pdf"]
    assert session["title"] == "lumen_ridge_report.pdf"


def test_query_answers_with_page_citations(client, uploaded_pdf, gemini):
    res = client.post("/api/pdf/query", json={
        "session_id": uploaded_pdf.session_id,
        "question": "What was the total apple harvest in 2025?",
        "chat_session_id": uploaded_pdf.chat_id,
    })
    assert res.status_code == 200
    body = res.json()
    assert body["answer"] == gemini.answer
    assert body["citations"], "expected at least one citation"
    assert all(1 <= c["page"] <= 4 for c in body["citations"])
    # Retrieved document text reaches the model as context, with the rules as a system instruction.
    assert "Lumen" in gemini.prompts[-1] or "tonnes" in gemini.prompts[-1] or "credits" in gemini.prompts[-1]
    assert "Answer ONLY from the provided context" in gemini.configs[-1].system_instruction


def test_query_persists_to_chat_session(client, uploaded_pdf):
    client.post("/api/pdf/query", json={
        "session_id": uploaded_pdf.session_id, "question": "Who is the treasurer?",
        "chat_session_id": uploaded_pdf.chat_id,
    })
    messages = client.get(f"/api/sessions/{uploaded_pdf.chat_id}").json()["messages"]
    assert [m["role"] for m in messages] == ["user", "assistant"]


def test_multi_document_upload(client):
    res = client.post("/api/pdf/upload", files=[
        ("files", ("lumen_ridge_report.pdf", fixture_bytes("lumen_ridge_report.pdf"), PDF)),
        ("files", ("harbor_lane_handbook.docx", fixture_bytes("harbor_lane_handbook.docx"), DOCX)),
    ])
    assert res.status_code == 200
    assert res.json()["files_processed"] == 2


def test_index_survives_restart(client, uploaded_pdf):
    """The index lives in Supabase, so a fresh process can load and query it."""
    from core.vector_store import load_vector_store

    store = load_vector_store(uploaded_pdf.session_id, OWNER_HASH)
    assert store.similarity_search("harvest", k=1)


def test_query_unknown_index_returns_404(client):
    res = client.post("/api/pdf/query", json={"session_id": "nope", "question": "hi"})
    assert res.status_code == 404
    assert res.json()["type"] == "SessionNotFoundError"


def test_upload_rejects_unsupported_type(client):
    res = client.post("/api/pdf/upload", files=[("files", ("notes.txt", b"hello", "text/plain"))])
    assert res.status_code == 400


def test_upload_corrupt_pdf_returns_422(client):
    res = client.post("/api/pdf/upload", files=[("files", ("bad.pdf", fixture_bytes("not_a_pdf.pdf"), PDF))])
    assert res.status_code == 422
    assert res.json()["type"] == "DocumentProcessingError"


def test_upload_scanned_pdf_explains_no_text(client):
    res = client.post("/api/pdf/upload", files=[("files", ("scan.pdf", fixture_bytes("scanned_page.pdf"), PDF))])
    assert res.status_code == 422
    assert "scanned" in res.json()["error"]


def test_deleting_session_deletes_its_index(client, uploaded_pdf, supabase):
    client.delete(f"/api/sessions/{uploaded_pdf.chat_id}")
    assert supabase.db["faiss_indexes"] == []


def test_index_and_session_store_only_the_hashed_owner(uploaded_pdf, supabase):
    assert [row["owner_id"] for row in supabase.db["faiss_indexes"]] == [OWNER_HASH]
    assert [row["owner_id"] for row in supabase.db["sessions"]] == [OWNER_HASH]
    assert OWNER not in repr(supabase.db)  # the raw X-Client-Id never reaches the database


def test_stranger_cannot_query_someone_elses_index(client, uploaded_pdf, gemini):
    calls_before = len(gemini.prompts)
    res = client.post("/api/pdf/query", headers=STRANGER,
                      json={"session_id": uploaded_pdf.session_id, "question": "harvest"})
    assert res.status_code == 404
    assert len(gemini.prompts) == calls_before


def test_stranger_cannot_upload_into_someone_elses_session(client, uploaded_pdf):
    res = client.post(
        "/api/pdf/upload", headers=STRANGER,
        files=[("files", ("lumen_ridge_report.pdf", fixture_bytes("lumen_ridge_report.pdf"), PDF))],
        data={"chat_session_id": uploaded_pdf.chat_id},
    )
    assert res.status_code == 404
    assert client.get(f"/api/sessions/{uploaded_pdf.chat_id}").json()["session_id"] == uploaded_pdf.session_id


def test_citations_name_the_source_file(client, uploaded_pdf):
    res = client.post("/api/pdf/query", json={"session_id": uploaded_pdf.session_id, "question": "harvest"})
    assert res.json()["citations"][0]["source"] == "lumen_ridge_report.pdf"


def test_citations_from_several_files_keep_their_own_source(client):
    files = [
        ("files", ("lumen_ridge_report.pdf", fixture_bytes("lumen_ridge_report.pdf"), PDF)),
        ("files", ("harbor_lane_handbook.docx", fixture_bytes("harbor_lane_handbook.docx"), DOCX)),
    ]
    session_id = client.post("/api/pdf/upload", files=files).json()["session_id"]
    from core.vector_store import load_vector_store
    store = load_vector_store(session_id, OWNER_HASH)
    sources = {doc.metadata["source"] for doc in store.docstore._dict.values()}
    assert sources == {"lumen_ridge_report.pdf", "harbor_lane_handbook.docx"}

    res = client.post("/api/pdf/query", json={"session_id": session_id, "question": "harvest"})
    citations = res.json()["citations"]
    keys = [(c["source"], c["page"]) for c in citations]
    assert keys and len(keys) == len(set(keys))
    assert {c["source"] for c in citations} <= sources


def test_same_page_number_in_two_files_gives_two_citations():
    from langchain.schema import Document

    from services.rag_service import _cite
    citations, seen = [], set()
    for source in ("a.pdf", "b.pdf", "a.pdf"):
        _cite(Document(page_content="text", metadata={"source": source, "page": 1}), citations, seen)
    assert [(c.source, c.page) for c in citations] == [("a.pdf", 1), ("b.pdf", 1)]


def test_index_built_before_sources_were_stored_still_cites_pages():
    from langchain.schema import Document

    from services.rag_service import _cite
    citations = []
    _cite(Document(page_content="text", metadata={"page": 3}), citations, set())
    assert citations[0].source is None and citations[0].page == 3


def test_upload_rejects_legacy_doc(client):
    res = client.post("/api/pdf/upload", files=[("files", ("old.doc", b"\xd0\xcf\x11\xe0", "application/msword"))])
    assert res.status_code == 400


def test_each_file_is_parsed_once(client, monkeypatch):
    import services.rag_service
    calls = []
    real = services.rag_service.extract_chunks_from_file

    def spy(file_bytes, filename):
        calls.append(filename)
        return real(file_bytes, filename)
    monkeypatch.setattr(services.rag_service, "extract_chunks_from_file", spy)

    res = client.post("/api/pdf/upload", files=[
        ("files", ("lumen_ridge_report.pdf", fixture_bytes("lumen_ridge_report.pdf"), PDF))])
    assert res.status_code == 200
    assert calls == ["lumen_ridge_report.pdf"]


def test_cleaning_keeps_paragraph_breaks_for_the_splitter():
    from core.chunker import _clean_text
    raw = "Title  line\t here\r\n\n\n\nFirst   paragraph.\n  Second\x00line."
    assert _clean_text(raw) == "Title line here\n\nFirst paragraph.\nSecond line."


def test_suggested_questions_use_the_lite_chain_only(client, monkeypatch, gemini):
    import services.gemini_service
    from tests.conftest import FakeGemini
    lite = FakeGemini()
    monkeypatch.setattr(services.gemini_service, "_suggest_chain", [("fake-lite", lite)])
    before = len(gemini.prompts)

    res = client.post("/api/pdf/upload", files=[
        ("files", ("lumen_ridge_report.pdf", fixture_bytes("lumen_ridge_report.pdf"), PDF))])
    assert res.json()["questions"] == ["What is A?", "What is B?", "What is C?"]
    assert len(lite.prompts) == 1
    assert len(gemini.prompts) == before  # the main chain was not used


def test_pdf_answer_names_the_model(client, uploaded_pdf):
    res = client.post("/api/pdf/query", json={"session_id": uploaded_pdf.session_id, "question": "harvest"})
    assert res.json()["model"] == "fake-primary"


def _add(client, uploaded_pdf, *files):
    return client.post("/api/pdf/upload", files=[("files", f) for f in files],
                       data={"chat_session_id": uploaded_pdf.chat_id, "add_to": uploaded_pdf.session_id})


HANDBOOK = ("harbor_lane_handbook.docx", fixture_bytes("harbor_lane_handbook.docx"), DOCX)


def test_added_files_join_the_conversations_files(client, uploaded_pdf, gemini):
    res = _add(client, uploaded_pdf, HANDBOOK)
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["files"] == ["lumen_ridge_report.pdf", "harbor_lane_handbook.docx"]
    assert body["session_id"] != uploaded_pdf.session_id
    session = client.get(f"/api/sessions/{uploaded_pdf.chat_id}").json()
    assert session["session_id"] == body["session_id"]
    assert session["documents"] == body["files"]

    # One question now reaches passages from both files.
    from core.vector_store import load_indexed_documents
    sources = {d.metadata["source"] for d in load_indexed_documents(body["session_id"], OWNER_HASH).docs}
    assert sources == {"lumen_ridge_report.pdf", "harbor_lane_handbook.docx"}
    # The old index is left as it was.
    old = {d.metadata["source"] for d in load_indexed_documents(uploaded_pdf.session_id, OWNER_HASH).docs}
    assert old == {"lumen_ridge_report.pdf"}


def test_adding_a_file_already_there_is_refused(client, uploaded_pdf):
    res = _add(client, uploaded_pdf, ("lumen_ridge_report.pdf", fixture_bytes("lumen_ridge_report.pdf"), PDF))
    assert res.status_code == 400
    assert "already in this conversation" in res.json()["detail"]


def test_a_conversation_holds_at_most_five_files(client, uploaded_pdf):
    docs = [(f"copy_{i}.docx", fixture_bytes("harbor_lane_handbook.docx"), DOCX) for i in range(5)]
    res = _add(client, uploaded_pdf, *docs)
    assert res.status_code in (400, 413)
    assert "this one has 1" in res.text and "at most 4 more" in res.text


def test_adding_to_someone_elses_index_is_a_404(client, uploaded_pdf):
    res = client.post("/api/pdf/upload", files=[("files", HANDBOOK)],
                      data={"add_to": uploaded_pdf.session_id}, headers=STRANGER)
    assert res.status_code == 404


class _Page:
    """A PDF page whose plain text comes out split, as some ticket and form generators make it."""
    def extract_text(self, extraction_mode="plain", **_):
        if extraction_mode == "layout":
            return " Ticket Fare                        ₹ 490.00\n Total Fare (all inclusive)        ₹ 502.70\n"
        return "Paymen t De tails\n₹ 490.00\n₹ 502.70\nTick et F are\nTotal F are (all inclusiv e)"


def test_split_words_switch_to_the_layout_reading():
    from core.chunker import _safe_extract_text
    assert _safe_extract_text(_Page()) == "Ticket Fare ₹ 490.00\nTotal Fare (all inclusive) ₹ 502.70"


def test_normal_text_keeps_the_plain_reading():
    from core.chunker import _safe_extract_text

    class Page:
        def extract_text(self, extraction_mode="plain", **_):
            return "LAYOUT" if extraction_mode == "layout" else "The harvest was 1,870 tonnes in 2025."
    assert _safe_extract_text(Page()) == "The harvest was 1,870 tonnes in 2025."


def test_removing_a_file_keeps_the_others_without_re_embedding(client, uploaded_pdf, monkeypatch):
    added = _add(client, uploaded_pdf, HANDBOOK).json()
    from langchain_community.embeddings import DeterministicFakeEmbedding

    import core.embeddings

    embedded = []

    class Counting(DeterministicFakeEmbedding):
        def embed_documents(self, texts):
            embedded.extend(texts)
            return super().embed_documents(texts)
    monkeypatch.setattr(core.embeddings, "get_embeddings", lambda: Counting(size=64))
    res = client.post("/api/pdf/remove", json={"session_id": added["session_id"], "filename": "lumen_ridge_report.pdf",
                                               "chat_session_id": uploaded_pdf.chat_id})
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["files"] == ["harbor_lane_handbook.docx"]
    assert embedded == []  # the remaining passages kept their vectors

    from core.vector_store import load_indexed_documents
    left = load_indexed_documents(body["session_id"], OWNER_HASH)
    assert {d.metadata["source"] for d in left.docs} == {"harbor_lane_handbook.docx"}
    assert left.store.index.ntotal == len(left.docs)
    assert left.store.similarity_search("volunteer coordinator", k=1)  # still searchable
    old = load_indexed_documents(added["session_id"], OWNER_HASH)
    assert {d.metadata["source"] for d in old.docs} == {"lumen_ridge_report.pdf", "harbor_lane_handbook.docx"}
    assert client.get(f"/api/sessions/{uploaded_pdf.chat_id}").json()["documents"] == ["harbor_lane_handbook.docx"]


def test_the_last_file_cannot_be_removed(client, uploaded_pdf):
    res = client.post("/api/pdf/remove", json={"session_id": uploaded_pdf.session_id,
                                               "filename": "lumen_ridge_report.pdf"})
    assert res.status_code == 400 and "only file" in res.json()["detail"]


def test_removing_from_someone_elses_index_is_a_404(client, uploaded_pdf):
    res = client.post("/api/pdf/remove", json={"session_id": uploaded_pdf.session_id, "filename": "x.pdf"},
                      headers=STRANGER)
    assert res.status_code == 404
