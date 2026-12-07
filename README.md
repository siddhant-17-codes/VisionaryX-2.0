# VisionaryX 2.0

[![CI](https://github.com/siddhant-17-codes/VisionaryX-2.0/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/siddhant-17-codes/VisionaryX-2.0/actions/workflows/ci.yml)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-blue)](./LICENSE)
![Python 3.12](https://img.shields.io/badge/python-3.12-3776AB?logo=python&logoColor=white)
![React 18](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![FastAPI](https://img.shields.io/badge/FastAPI-0.115-009688?logo=fastapi&logoColor=white)

**An AI workspace that cites its sources: ask questions across your PDFs and Word files
and every answer names the file, page or section it came from. It also answers questions
about images and generates new ones.**

Built by **Siddhant Thakur** · [GitHub](https://github.com/siddhant-17-codes) · [LinkedIn](https://www.linkedin.com/in/siddhantthakur-/)

**Live:** [visionaryx-dusky.vercel.app](https://visionaryx-dusky.vercel.app)

![VisionaryX landing page: a page of the sample Word file with "600,000 credits" marked, next to the answer that cites it](docs/assets/landing.png)

![VisionaryX Documents: the two sample files open, a question across both is answered with three citations, a citation opens its passage beside the answer, and "How this answer was found" lists the passages read](docs/assets/visionaryx-demo.gif)

The full 82-second walkthrough, recorded on the live site with real model answers: the
landing page, then Documents with the two sample files (a question, its three cited
sources, a citation opened beside the answer, and how the answer was found), then Chat,
Images and Generate:

https://github.com/user-attachments/assets/4362bff1-e3a7-43d3-9988-8f6b64cbcabb

**At a glance:** four AI features in one workspace · hybrid retrieval (FAISS meaning
search + BM25 keyword search, merged with reciprocal rank fusion) · answers that cite
numbered sources inline and show how they were found · a second, wider search before
it ever says "not found", and it never claims a file lacks something it only failed to
find · add or remove files mid-conversation without starting over · streamed answers ·
keeps working when a free service is asleep or out of quota · runs entirely on free tiers
(Vercel, Render, Supabase, Gemini, Cloudflare Workers AI) · 191 backend and 92 frontend
tests, all passing (2026-12-07).

**Contents:** [Problem](#the-problem) · [What it does](#what-it-does) ·
[Architecture](#architecture) · [Stack](#tech-stack) ·
[Reading the code](#how-to-read-this-codebase) ·
[RAG and citations](#how-rag-and-citations-work) ·
[Algorithms](#algorithms-and-techniques) ·
[Engineering decisions](#engineering-decisions) · [Run it locally](#run-it-locally) ·
[Status and limits](#status-and-limits) · [Roadmap](#roadmap) ·
[Documentation](#documentation)

---

## The problem

A chatbot that has read your documents will answer confidently whether or not the answer
is in them. Once a model mixes what it was given with what it already "knows", you can no
longer tell a fact from your file apart from a plausible guess, and checking means
re-reading the documents yourself.

VisionaryX answers **only** from the passages it retrieved and shows them as numbered
sources under the answer: which file, which page of a PDF or which heading of a Word
document, and the text itself. You can check an answer in seconds instead of trusting it.

The opposite failure matters as much. A search that misses is not proof that the file
lacks the answer, so VisionaryX never says "this isn't in your documents" on a first miss.
It searches again, wider, and if that misses too it says it **couldn't find** it and shows
the closest passages, so you can see for yourself.

Originally built as a team project during my MCA, where I led the development; I later
rebuilt it as VisionaryX 2.0 and, in October 2026, revived and hardened it on my own.
What the revival involved is under [Engineering decisions](#engineering-decisions).

## What it does

| Feature | What you do | What you get |
|---|---|---|
| **Documents (RAG)** | Upload up to five PDF or DOCX files, or open the sample files in one click, and ask a question. Add or remove files at any point in the conversation | A streamed answer drawn only from your files, with inline [n] citations you can click to read the passage, and a "How this answer was found" panel showing every passage read, how it matched and which model wrote the answer. When the first search misses, a second, wider one runs before anything is said; if that misses too, you get the closest passages instead of a false "not available" |
| **Chat** | Talk to the model | A streamed multi-turn conversation that keeps its context, saved in your history |
| **Images** | Upload an image (a chart, a photo, a screenshot) and ask about it | Gemini's answer about that image |
| **Generate** | Describe a picture | A FLUX.1 [schnell] image you can download |

Every answer says which model actually wrote it ("Answered by gemini-2.5-flash"), because
when the main model's free quota runs out a lighter one takes over. When a free service is
asleep or out of quota, the page says what happened, what still works and when it will be
back, in the visitor's own time zone.

![Documents: one question across the sample PDF and Word file, answered with three citations; the third source is open beside the answer and "How this answer was found" lists the passages read](docs/assets/pdf-answer.png)

| Images | Generate |
|---|---|
| ![Images: the sample harvest chart and the answer to which year had the biggest harvest, and by how much](docs/assets/image-query.png) | ![Generate: a watercolour of an apple orchard at sunrise with a small wooden cold-storage barn](docs/assets/text-to-image.png) |

## Architecture

```mermaid
flowchart LR
    U(["Browser<br/>anonymous X-Client-Id"])

    subgraph Vercel
        FE["React 18 + Vite<br/>single-page app"]
    end

    subgraph Render["Render (free web service)"]
        API["FastAPI<br/>rate limits · CORS allow-list<br/>ownership checks"]
        RAG["RAG pipeline<br/>chunking · FAISS search"]
    end

    G["Google Gemini<br/>chat · vision · embeddings"]
    SB[("Supabase Postgres<br/>sessions · FAISS indexes<br/>RLS on")]
    CF["Cloudflare Workers AI<br/>FLUX.1 schnell"]
    HF["Hugging Face<br/>fallback"]
    KA["GitHub Actions<br/>keep-alive every 3 days"]

    U --> FE
    FE -->|"HTTPS + X-Client-Id"| API
    API --> RAG
    RAG -->|"embed + answer"| G
    API -->|"chat + vision"| G
    API -->|"service key, rows scoped by owner"| SB
    RAG -->|"index as JSON"| SB
    API -->|"text to image"| CF
    CF -.->|"on failure"| HF
    KA -.->|"GET /health/db"| API
```

There are no accounts. The browser creates a random ID once, keeps it in `localStorage`
and sends it as `X-Client-Id`; the backend stores only its SHA-256 and shows each browser
only its own conversations. Each feature's request lifecycle, the deployment and the
security model are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

```text
backend/     FastAPI app: routers/ (HTTP), services/ (Gemini, RAG, images), core/ (chunking,
             embeddings, FAISS codec, storage, rate limits), tests/ (pytest, all upstreams faked)
frontend/    React app: pages/, components/, hooks/, api/ (axios client), utils/
supabase/    schema.sql for a fresh project
examples/    fictional files to try it with (used in the demo)
scripts/     rag_walkthrough.py (the RAG pipeline, stage by stage), demo/ (the recorder for the
             video above), checks/ (mobile layout check)
docs/        architecture, the RAG deep dive, release notes, README assets
```

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 18, Vite 6, React Router 7, Tailwind CSS 3, axios, react-markdown; hosted on Vercel |
| Backend | Python 3.12, FastAPI 0.115, Pydantic 2, Uvicorn; hosted on Render (free tier) |
| Language models | Google Gemini via `google-genai` 2.8: `gemini-2.5-flash`, falling back to `gemini-3.5-flash-lite` and `gemini-3.1-flash-lite` |
| Retrieval | LangChain text splitter, `gemini-embedding-001` embeddings, FAISS (`faiss-cpu`) |
| Documents | `pypdf` (PDF pages), `python-docx` (headings and tables) |
| Storage | Supabase Postgres through its REST API (`postgrest`), row-level security on |
| Image generation | FLUX.1 [schnell] on Cloudflare Workers AI, Hugging Face Inference Providers as fallback |
| Tests and CI | pytest, Vitest + Testing Library, ruff, ESLint; GitHub Actions on every push |

## How to read this codebase

In this order, each file builds on the ones before it:

1. [`backend/main.py`](backend/main.py): the app, its middleware (size limit, error catch, CORS, request log) and the health checks.
2. [`backend/routers/deps.py`](backend/routers/deps.py): the anonymous client ID, its SHA-256, the ownership check and upload caps.
3. [`backend/routers/pdf.py`](backend/routers/pdf.py): the two PDF Chat routes, upload and question.
4. [`backend/core/chunker.py`](backend/core/chunker.py): PDF and DOCX text extraction and chunking.
5. [`backend/core/embeddings.py`](backend/core/embeddings.py): Gemini embeddings and batching.
6. [`backend/core/vector_store.py`](backend/core/vector_store.py): building and loading a FAISS index.
7. [`backend/services/rag_service.py`](backend/services/rag_service.py): retrieval, the adaptive threshold and citations.
8. [`backend/services/gemini_service.py`](backend/services/gemini_service.py): the model chain, prompts and typed errors.
9. [`backend/core/faiss_codec.py`](backend/core/faiss_codec.py): saving indexes as JSON and reading old pickles safely.
10. [`backend/core/storage.py`](backend/core/storage.py): every Supabase read and write, scoped by owner.
11. [`backend/core/rate_limit.py`](backend/core/rate_limit.py): per-IP sliding-window limits.
12. [`backend/services/image_service.py`](backend/services/image_service.py): image providers and the paused state.
13. [`frontend/src/api/client.js`](frontend/src/api/client.js): one axios client; adds `X-Client-Id` and turns failures into typed errors.
14. [`frontend/src/hooks/usePDF.js`](frontend/src/hooks/usePDF.js): the PDF Chat page's state, from upload to answer.
15. [`frontend/src/components/pdf/CitationCard.jsx`](frontend/src/components/pdf/CitationCard.jsx): how a citation is shown.
16. [`backend/tests/conftest.py`](backend/tests/conftest.py): how every external service is faked in tests.
17. [`scripts/rag_walkthrough.py`](scripts/rag_walkthrough.py): the whole RAG pipeline in one script, printing each stage.

## How RAG and citations work

```mermaid
flowchart TB
    subgraph Upload["Upload: once per set of files"]
        direction LR
        D["PDF / DOCX"] --> X["Extract text<br/>PDF: per page, layout reading<br/>when words come out split<br/>DOCX: per heading,<br/>tables as rows"]
        X --> C["Split into chunks<br/>1,000 chars,<br/>150 overlap"]
        C --> E["Embed each chunk<br/>gemini-embedding-001"]
        E --> I[("FAISS index as JSON<br/>in Supabase, owned<br/>by this browser")]
        I -. "add files: only new<br/>passages embedded<br/>remove: vectors reused" .-> I
    end

    subgraph Ask["Each question"]
        direction LR
        Q["Question"] --> QE["FAISS: 8 nearest<br/>by meaning"]
        Q --> KW["BM25: 8 best<br/>by exact words"]
        QE --> M["Merge ranks (RRF),<br/>keep top 5"]
        KW --> M
        M --> T["Keep: within 1.4x of the<br/>best distance, or a top-2<br/>keyword match"]
        T --> N["Number sources<br/>[1] [2] by file,<br/>page, section"]
        N --> A["Gemini answers from<br/>those sources only,<br/>citing [n]"]
        N --> P["No model left?<br/>Return the passages"]
        A -- "nothing in these<br/>passages" --> W["Second look: 16 + 16<br/>candidates, all 12<br/>best sent, none filtered"]
        W --> A2["Answer with [n]"]
        W --> NF["Still nothing: 'couldn't<br/>find it', with the 3<br/>closest passages"]
    end

    Upload ~~~ Ask
```

What happens when you ask a question (`POST /api/pdf/query`):

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant R as routers/pdf.py
    participant S as rag_service.py
    participant DB as Supabase
    participant G as Gemini

    B->>R: question + X-Client-Id (POST /api/pdf/query/stream)
    R->>R: rate limit, owner = SHA-256(id), 404 if the chat is not yours
    R->>S: prepare_query
    S->>S: index from memory cache, else load this owner's index from Supabase
    S->>G: embed the question (RETRIEVAL_QUERY), skipped on quota or timeout
    S->>S: FAISS top 8 + BM25 top 8, merged by reciprocal rank fusion, top 5
    S->>S: keep, then number one source per (file, page, section)
    S-->>B: event: retrieval (every passage read, how it matched)
    S->>G: system instruction + history + numbered sources + question
    G-->>B: event: model, then delta events as the text is written
    alt the model finds nothing in these passages
        S->>S: hold that sentence back (it is never shown)
        S-->>B: event: look, then event: retrieval (the wider set)
        S->>G: second look with up to 12 passages, none filtered out
        G-->>B: delta events, or nothing again
    end
    S->>S: which [n] the answer actually cited
    S-->>B: event: done (answer and citations, or not_found with the 3 closest passages)
```

1. **Extraction keeps the location.** A PDF is read page by page, with fallbacks for
   awkward layouts. Some generators (e-tickets, invoices) produce text whose words come out
   split ("Paymen t De tails") and whose amounts land far from their labels; when a page's
   text shows many such fragments, it is read in layout mode instead, which keeps
   "Total Fare … ₹ 502.70" on one line. Ordinary PDFs keep the normal reading, because
   layout mode would merge the two columns of a paper; a Word file has no pages, so each chunk is labelled with the heading
   it falls under, and tables are read in order, one row per line. A scanned PDF with no
   text layer is refused with a clear message rather than indexed empty.
2. **Chunks never cross a page or a section,** so each one has an exact location.
3. **Two searches, one ranking.** FAISS finds passages that mean the same thing; BM25
   finds passages that use the same words, which is where embeddings are weakest (names,
   codes, figures like "600,000"). Reciprocal rank fusion merges the two by rank, so their
   incompatible scores are never compared. If the question can't be embedded (quota,
   timeout), search continues on keywords alone instead of failing.
4. **Retrieval adapts to the question.** A passage is kept if it is within 1.4× of the best
   distance, or if it is one of the top two keyword matches. If nothing passes, the top
   two are used anyway.
5. **Sources are numbered and the model cites them.** Kept passages are grouped into one
   source per (file, page, section) and numbered. The model must put [n] after each
   sentence that uses a source; the response marks which sources were actually cited, so
   the UI can show exactly those.
6. **Citations can't point to a passage that doesn't exist.** The numbered sources are
   built from retrieval before the model is called; a number the model invents is
   ignored.
7. **No model left is not an error.** If every model in the chain is out of quota, search
   still worked, so the best passages are returned with their citations and the time
   written answers are expected back.
8. **A miss gets a second, wider look.** When the model says the passages don't hold the
   answer, the search runs again with twice the candidates (16 by meaning, 16 by words)
   and sends the best 12 with no filtering, so a passage that ranked just below the cut
   (a table row, an odd layout) is still read. It costs one extra call, only on a miss,
   and only when the wider set has something new. While streaming, the "not found"
   sentence is held back, so it is never shown and then taken away.
9. **Never a false "not available".** If the second look also misses, the answer says the
   search **couldn't find** it, not that the file lacks it, suggests why (a scan, an
   image, a table) and what helps (the file's own words), and shows the three closest
   passages. No error styling: the conversation carries on.
10. **Conversations keep their files and their sources.** Files can be added to an open
    conversation (up to five) or removed from it. Adding copies the index and embeds only
    the new passages; removing rebuilds it from the vectors already stored, with no
    embedding calls. The old index is never changed in place. Every saved answer keeps
    its citations, with their text, and its trace, so a reopened conversation shows them
    exactly as they were.

**Key numbers**, all from the code:

| | |
|---|---|
| Chunk size and overlap | 1,000 and 150 characters |
| Embedding model and size | `gemini-embedding-001`, 3,072 dimensions, unit-length vectors |
| Index | `faiss.IndexFlatL2`: exact search, squared Euclidean distance |
| Candidates per search | 8 by meaning (FAISS) and 8 by words (BM25) |
| Fusion | reciprocal rank fusion, k = 60; top 5 passages go on |
| Kept if | distance ≤ min(1.4 × best distance, 2.0), or a top-2 keyword match |
| History sent with a question | last 40 messages; a short follow-up is searched together with the previous question |
| Second look (on a miss) | 16 candidates per search, best 12 sent, none filtered; at most one extra call |
| Upload limits | 5 files per conversation, 10 MB each; add or remove files at any time; unreadable files are skipped with a reason |
| Citation text | the full passage(s) for that file, page or section |
| Index cache | 12 most recently used indexes kept in server memory |

The full walk-through, with a worked example on real distances and a glossary, is in
**[docs/RAG_DEEP_DIVE.md](docs/RAG_DEEP_DIVE.md)**.

## Algorithms and techniques

Every row is read from the code; techniques the project does not use are listed as such
under [What would change at a larger scale](#what-would-change-at-a-larger-scale).
N = chunks in a chat's index, d = 3,072 (embedding dimensions), k = 5.

| Stage | Algorithm or technique | Key parameters | Complexity | Why this choice | File |
|---|---|---|---|---|---|
| PDF text extraction | Page-by-page extraction with ordered fallbacks (pypdf standard mode, layout mode, a text-visitor callback), then regex clean-up that keeps line breaks | Pages numbered from 1; blank pages skipped; no text anywhere → refused | O(size of the file) | The page number becomes the citation; fallbacks recover text from awkward layouts | `backend/core/chunker.py` |
| DOCX text extraction | In-order walk of paragraphs and tables; `Heading*` styles open a section; table rows read cell by cell, merged cells de-duplicated, joined with ` \| ` | Page 0, section = heading | O(paragraphs + table cells) | Word files have no pages; headings give a location to cite | `backend/core/chunker.py` |
| Chunking | Recursive character splitting with separator priority (LangChain `RecursiveCharacterTextSplitter`), run separately on each page or section | 1,000 characters, 150 overlap; separators `\n\n`, `\n`, `. `, space, then single characters | Roughly linear in text length per separator level (at most 5 levels) | Chunks end at the most natural boundary and never cross a page or section | `backend/core/chunker.py` |
| Embeddings | Dense transformer embeddings with asymmetric task types | `gemini-embedding-001`, 3,072 dimensions; `RETRIEVAL_DOCUMENT` for chunks, `RETRIEVAL_QUERY` for questions; vectors arrive with length 1 (not normalised by the app); batches of ≤ 100 texts and ~20,000 tokens | ⌈N / 100⌉ API calls per upload, 1 per question | Questions land near the passages that answer them; same settings as before the SDK change, so old indexes still match | `backend/core/embeddings.py` |
| Vector index | Exact k-nearest-neighbour search, FAISS `IndexFlatL2` (brute force, no training, no compression) | Squared Euclidean distance; for unit vectors d = 2 − 2·cos θ | Build O(N·d); search O(N·d) per question; 12,288 bytes per vector | Each chat's corpus is small (the worked example has N = 9), so exact search takes milliseconds and never misses a match | `backend/core/vector_store.py` |
| Retrieval filtering | Top-k, then a relative (adaptive) distance threshold, with a top-2 fallback | k = 5; keep distance ≤ min(1.4 × best, 2.0) | O(k) | Adapts to each question; a fixed cut-off is too strict for vague questions and too loose for precise ones | `backend/services/rag_service.py` |
| Prompt grounding | System instruction plus a context block | Kept chunks in distance order, separated by `---` lines (not numbered); `Context: … Question: …`; last 40 history messages as real turns | O(context length) | Rules in the system instruction, sources in the turn; the model has an exact sentence for "not in the documents" | `backend/services/gemini_service.py` |
| Citation construction | Built from the retrieved chunks, de-duplicated with a set keyed on (file, page, section) | Excerpt = first 200 characters | O(k) | Cards cannot be hallucinated; the file name disambiguates "page 1" across files | `backend/services/rag_service.py` |
| Index persistence | JSON codec: `faiss.serialize_index` bytes in base64, plus chunk texts and metadata; old pickles read by an allow-list unpickler that maps two classes to inert stand-ins | Format `visionaryx-faiss/1`, stored as JSON text with no further encoding (rows from 2.0.0 and earlier: base64) | O(N·d) | Loading a row can no longer run code, and indexes saved before the change still load | `backend/core/faiss_codec.py` |
| Client ID hashing | SHA-256 of a random browser ID | ID: 16–64 of `A–Z a–z 0–9 _ -`; the browser makes 32 hex characters | O(1) | A stored hash cannot be replayed as the header | `backend/routers/deps.py` |
| Rate limiting | Sliding-window log per IP (a deque of timestamps) | 20/min Gemini routes, 5/min uploads, 10/min and 20/day images, 60/min session calls | Amortised O(1) per request; memory O(limit) per IP | Exact limits with no burst at window edges; one instance, so memory is enough | `backend/core/rate_limit.py` |
| Model fallback | Ordered failover chain | `gemini-2.5-flash` → `gemini-3.5-flash-lite` → `gemini-3.1-flash-lite`; next on 429, 404, 500, 503, 504 or timeout; 30 s per attempt, SDK retries off | At most 3 attempts | Each model has its own free quota | `backend/services/gemini_service.py` |
| Image quota pause | A time-based circuit breaker | All providers out of quota → no calls until 00:00 UTC (Hugging Face alone: 1 hour); 503 with `Retry-After` | O(1) | Stops wasted calls and lets the page say when images are back | `backend/services/image_service.py` |

### In plain words

When you upload files, VisionaryX reads them page by page (or heading by heading in a Word
file) and cuts the text into passages of up to 1,000 characters. Each passage is turned
into a list of 3,072 numbers that captures its meaning, so passages about similar things
get similar numbers. When you ask a question, the question is turned into numbers the same
way, and the five passages with the closest numbers are found. Passages much further away
than the best one are dropped. The rest are given to Gemini with the instruction to answer
only from them, and the same passages are shown under the answer as its sources.

### Under the hood

The embeddings are dense vectors from a transformer model, with separate task types for
stored passages and for questions. Search is exact k-nearest-neighbour over a flat FAISS
index with squared Euclidean distance; because Gemini returns unit-length vectors, this
ranks passages exactly as cosine similarity would. A flat index fits this project's scale:
each chat has its own small corpus (at most 5 files), so comparing the question with every
vector costs O(N·d), about 28,000 multiply-adds in the worked example and a few
milliseconds even at 10,000 chunks. The adaptive threshold is relative to the best match
rather than absolute, which suits a metric whose typical values shift with the documents
and the wording of the question.

### What would change at a larger scale

These are **not used** in VisionaryX today; they are what a system with much more data
would add. An approximate index (IVF or HNSW) or a vector database once one collection
grows to hundreds of thousands of vectors. Hybrid search, combining BM25 keyword ranking
with the vectors, for names and codes that embeddings blur. A reranking model over a
larger candidate set. OCR for scanned PDFs. And an evaluation set measuring recall@k, so
that a change to chunk size or the threshold is judged by numbers. Each is explained in
[the deep dive](docs/RAG_DEEP_DIVE.md#10-limitations-and-what-production-systems-add).

## Engineering decisions

**1. Reviving a deployment that had stopped working**

- *Problem:* by October 2026 the live demo was broken. The free Supabase project had
  **paused** after a week without traffic, so conversations could not be saved or loaded.
  Hugging Face had **retired** the free endpoint for FLUX.1 [schnell] (HTTP 410 Gone).
  An old backend on another Render account (the `-g44d` service) was still running with
  the project's keys, and the keep-alive workflow was pinging it instead of the real
  backend. Opening any page other than the home page directly returned Vercel's 404.
- *What I did:* added `GET /health/db`, which runs one tiny real query, and a GitHub
  Actions workflow that calls it every three days with retries for cold starts
  (`.github/workflows/keep-alive.yml`, `backend/main.py`), so Supabase sees activity and
  never pauses. A rewrite in `frontend/vercel.json` serves the app for every route. I
  rotated every key (Supabase, Gemini, Hugging Face), which cut the stale `-g44d` service
  off, and moved the backend to Supabase's new `sb_secret_` keys
  (`backend/core/storage.py` calls the REST API directly because `supabase-py` 2.7 rejected
  them). Image generation moved to a new provider (decision 4).
- *Why:* a portfolio demo that silently breaks is worse than none. Each failure now has
  either a mechanism that prevents it (keep-alive) or an honest message when it happens.

**2. Per-browser session ownership: hashed IDs, 404 not 403, RLS**

- *Problem:* every visitor saw every other visitor's conversations, and any session could
  be read or deleted by ID.
- *What I did:* each browser sends a random `X-Client-Id`; the backend stores only
  `SHA-256(id)` as `owner_id` (`owner_id` in `backend/routers/deps.py`), and every read and
  write is filtered by it (`backend/core/storage.py`). Someone else's session answers
  **404, exactly like a session that does not exist**, and the check runs before any model
  call, so a guessed ID costs no quota. Deleting a chat now also deletes its FAISS index,
  which was never removed before. The migration
  (`backend/migrations/001_session_ownership.sql`) added the columns, removed unowned rows
  after a row-count preview, and turned on row-level security with no policies, so
  Supabase's public keys can read nothing; only the backend's secret key can.
- *Why:* a `403` would confirm that a session exists, turning the API into an enumeration
  oracle. Storing the hash means a copied database row is not a working header.
  Tests: `backend/tests/test_sessions.py`.

**3. A model fallback chain with typed errors**

- *Problem:* the free tier allows about 20 requests a day on `gemini-2.5-flash`. When it
  ran out, every feature failed with a generic error, and errors were classified by
  matching text in exception messages.
- *What I did:* every Gemini call goes through one chain: `gemini-2.5-flash`, then
  `gemini-3.5-flash-lite`, then `gemini-3.1-flash-lite`, each with its own quota
  (`GEMINI_MODELS` overrides it). The next model is tried on 429, 404, 500, 503, 504 or a
  timeout; a bad request is not retried, so it does not burn the fallbacks. Failures map
  to typed errors **by HTTP status, never by message text** (`classify_google_error` in
  `backend/services/gemini_service.py`): quota is 429, unavailable 503, timeout 504. Each
  attempt has a 30-second timeout with the SDK's own retries off
  (`backend/core/genai_client.py`), so three attempts fit inside the frontend's 120 s.
  Suggested questions use lite models only, so they never spend the main model's quota.
  The UI shows which model answered.
- *Why:* the app degrades to a lighter model instead of failing, and says so.
  Tests: `backend/tests/test_resilience.py`.

**4. Image generation with an honest paused state**

- *Problem:* Hugging Face's free credits for FLUX were used up (HTTP 402), so Text to
  Image failed for everyone with a server error.
- *What I did:* images now come from FLUX.1 [schnell] on Cloudflare Workers AI, with
  Hugging Face as fallback (`backend/services/image_service.py`). Cloudflare's free
  allowance is 10,000 neurons a day, reset at 00:00 UTC, and one image at 4 steps costs
  57.6, so about 170 images a day are shared by every visitor; one visitor may generate
  20 a day (`backend/core/rate_limit.py`). When every provider reports its quota used up,
  generation **pauses until the reset**, returns 503 with `Retry-After`, and makes no
  further calls; `GET /api/generate/status` lets the page say "paused" and disable the
  button before anyone types a prompt.
- *Why:* "try again later" with no time is a guess the user has to make; the paused state
  tells them when, and stops wasted calls. The test suite blocks any real Cloudflare call
  (`backend/tests/conftest.py`), after one early run sent real requests.

**5. FAISS indexes without pickle, still reading the old ones**

- *Problem:* indexes were stored as pickles and loaded with LangChain's
  `allow_dangerous_deserialization`, so anyone able to write a row could run code on the
  server.
- *What I did:* new indexes are JSON: the raw FAISS index (base64) plus each chunk's text
  and metadata (`backend/core/faiss_codec.py`), stored as text with no further encoding
  since 2.0.1 (2.0.0 base64-encoded the JSON once more; those rows still load, and
  `backend/tests/test_index_storage.py` covers all three formats). Pickled indexes saved
  before 2.0.0 still load, through a **data-only unpickler** that maps the only two
  classes they contain to inert stand-ins and refuses everything else, so no class code
  runs.
- *Why:* existing PDF chats kept working through the change, with no migration and no
  re-upload. `backend/tests/test_faiss_codec.py` checks that an old blob and the new format
  load identically (IDs, text, metadata, every vector, search results) and that a tampered
  pickle is refused without executing. The same care applied when moving from the
  deprecated `google-generativeai` to `google-genai`: the new embedding code produces
  vectors with cosine similarity 1.000000 to the old ones, so old indexes still match new
  questions.

**6. CORS that actually restricts, and 500s the browser can read**

- *Problem:* CORS allowed every origin, and `ALLOWED_ORIGINS` was read but never used. An
  unhandled exception became a 500 outside the CORS middleware, so the browser reported a
  CORS failure instead of the error.
- *What I did:* `ALLOWED_ORIGINS` is now the allow-list, and the app refuses to start if it
  is set but empty, rather than silently blocking the live site. A middleware inside CORS
  turns unhandled exceptions into a generic JSON 500 (`backend/main.py`).
- *Why:* other sites cannot spend the API's quota from a visitor's browser, and real
  errors reach the user as errors. Tests: `backend/tests/test_cors.py`.

**7. Rate limits, size limits and a server that does not freeze**

- *Problem:* nothing limited usage, uploads had no size cap, and every route was
  `async def` while calling blocking SDKs, so one upload froze the whole server: `/health`
  took 14.4 s during an upload.
- *What I did:* per-IP sliding-window limits per minute: 20 for the Gemini routes
  together, 5 uploads, 10 images, 60 session calls (`backend/core/rate_limit.py`). The IP
  comes from `CF-Connecting-IP`: [Render's own guide](https://render.com/articles/host-pocketbase-on-render)
  says Cloudflare writes that header on every request to a Render web service and
  overwrites whatever the caller sent. `X-Forwarded-For`, which a caller can pad, is only a
  fallback, read from the right. Uploads are capped at 5 files of 10 MB and images at
  8 MB, and a whole request over 51 MB is refused from its `Content-Length` before the
  body is parsed (`backend/routers/deps.py`). Route
  handlers became plain `def`, which FastAPI runs in its thread pool.
- *Why:* one visitor cannot use up the shared free quotas, and one slow request no longer
  blocks everyone else. `backend/tests/test_concurrency.py` runs a blocking chat next to
  `/health` and fails if `/health` waits.

**8. Every bug was a failing test before it was a fix**

- *Problem:* the October 2026 audit found defects across the backend, the frontend and
  the deployment: security, robustness, feature and UI problems, each given an ID (S4,
  R3, F6, U5…) that the commit fixing it names.
- *What I did:* before changing any code, I wrote a pytest suite that fakes Supabase,
  Gemini, Cloudflare and Hugging Face (so it never touches the network or spends quota),
  and a Vitest suite for the frontend. Each known bug went in as a **strict** expected
  failure naming the branch that would fix it (`pytest.mark.xfail(strict=True)`,
  `it.fails`). A strict xfail turns red when the bug is fixed, so each fix branch had to
  flip its own tests and remove the marker. Fixes went in one branch per area, each merged
  only with CI green.
- *Why:* the test proves the bug existed and proves the fix, and nothing was "fixed" that
  a test had not shown was broken. CI (`.github/workflows/ci.yml`) runs ruff, pytest,
  ESLint, Vitest and a production build on every push.

**9. Retrieval that admits a miss instead of inventing an absence**

- *Problem:* in December 2026 a real train e-ticket was uploaded and asked for its total
  fare, and the answer was "This information is not available in the uploaded
  documents", with a trace underneath that read like evidence. The fare was on the
  ticket. Two things had failed: the PDF's text came out with split words and with the
  amounts in a different passage from their labels, so no passage said
  "Total Fare ₹502.70"; and the app turned the search's miss into a claim about the file.
  Separately, a wrong upload meant starting a new conversation, and reopened
  conversations lost their clickable sources.
- *What I did:* a split-word detector picks pypdf's layout reading only where the plain
  reading is broken (`_safe_extract_text` in `backend/core/chunker.py`). A miss now
  triggers a second, wider retrieval with no filtering (`widen` in
  `backend/services/rag_service.py`), and the streaming route holds back a possible
  "not found" sentence until it is sure (`could_be_miss`). A final miss returns
  `kind: "not_found"`: an honest sentence and the three closest passages, rendered
  without an error style or a trace. Files can be added (`add_to` on
  `POST /api/pdf/upload`: the index is copied and only new passages are embedded) and
  removed (`POST /api/pdf/remove`: rebuilt from stored vectors, no embedding calls).
  Saved answers keep their citations and trace.
- *Why:* in a tool built on "check the source", saying a document lacks something it
  actually contains is the worst error it can make, worse than saying nothing. The extra
  model call is only spent on misses, where it buys the most. Every case is a test,
  including "the miss sentence is never streamed" and "removing a file embeds nothing".

## Run it locally

These steps were run from a fresh clone on 2026-10-31, on Windows 11 with Python 3.12.13
and Node.js 24.11 (Git Bash). CI runs the tests on Ubuntu.

**Prerequisites:** Python 3.12, Node.js 20 or later, a free
[Supabase](https://supabase.com) project and a [Gemini API key](https://aistudio.google.com/apikey).
Image generation also needs a Cloudflare account (Workers AI) or a Hugging Face token.

**1. Clone and create the database**

```bash
git clone https://github.com/siddhant-17-codes/VisionaryX-2.0.git
cd VisionaryX-2.0
```

In your Supabase project, open the SQL editor, paste [`supabase/schema.sql`](./supabase/schema.sql)
and run it once. It creates the two tables and turns on row-level security.

**2. Backend** (first terminal)

```bash
cd backend
python3.12 -m venv .venv          # Windows: py -3.12 -m venv .venv
source .venv/bin/activate         # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
cp .env.example .env
```

Edit `backend/.env` ([`backend/.env.example`](./backend/.env.example) explains each line):

- `GOOGLE_API_KEY`: your Gemini key.
- `SUPABASE_URL` and `SUPABASE_SERVICE_KEY`: the project URL and a secret key
  (`sb_secret_...`, or the legacy `service_role` key). Never use this key in a frontend.
- `ALLOWED_ORIGINS=http://localhost:5173` (comma-separate more origins).
- For images: `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` (a token with Workers AI
  permission), and/or `HUGGINGFACEHUB_API_TOKEN`. The Hugging Face variable must be
  present even if empty.

```bash
uvicorn main:app --host 127.0.0.1 --port 8000
```

The backend is ready when `http://127.0.0.1:8000/health/db` returns
`{"status":"ok","database":"ok"}`. Interactive API docs are at
`http://127.0.0.1:8000/docs`.

**3. Frontend** (second terminal)

```bash
cd frontend
npm ci
cp .env.example .env              # VITE_API_URL=http://localhost:8000
npm run dev
```

Open `http://localhost:5173`, choose **Launch workspace**, then **PDF Chat**, and upload
both files in [`examples/`](./examples/) (`lumen_ridge_annual_report_2025.pdf` and
`lumen_ridge_cold_storage_plan.docx`). Ask *"When will the new cold-storage building
open, and what will it cost?"*: the answer is 1 September 2026 and 600,000 credits, with
sources from both files. For Image Query, use `examples/lumen_ridge_harvest_chart.png`.

**4. Tests and lint**

```bash
cd backend && pytest              # 135 passed
cd frontend && npm test           # 56 passed, 13 files
```

Counts are from 2026-10-31. Neither suite needs keys or a network: every external service
is faked. Lint: `ruff check .` in `backend/` (and `ruff check --config pyproject.toml ../scripts`
for the helper scripts), `npm run lint` in `frontend/`.

With GNU make and a POSIX shell (macOS, Linux, Git Bash or WSL), the root
[`Makefile`](./Makefile) wraps these: `make install`, `make dev` (backend and frontend
together), `make test`, `make lint`. `make help` lists them.

## Status and limits

**VisionaryX is live** at [visionaryx-dusky.vercel.app](https://visionaryx-dusky.vercel.app),
with the backend on Render. Everything runs on free tiers, which sets its limits:

- **Cold start.** Render stops the free backend after 15 minutes without traffic; the
  first request then takes about a minute
  ([Render's FAQ](https://render.com/docs/faq)). Opening any page starts waking it; a
  question asked meanwhile is held and sent once the server answers.
- **Daily model quota.** About 20 answers a day come from `gemini-2.5-flash`; after that,
  lite models answer, and the UI shows which one. When every model's quota is used up,
  document questions still return the best passages, and the page shows when written
  answers are back (midnight Pacific time, in the visitor's own time zone).
- **Images.** About 170 a day are shared by every visitor, at most 20 per visitor. When
  the allowance is used up, Text to Image shows when it will be back (00:00 UTC). Images
  are 512×512.
- **History lives in your browser.** There are no accounts. Your conversations are tied
  to an ID in this browser's storage: another browser or device cannot see them, and
  clearing site data loses access to them.
- **What is stored.** Conversations and the text extracted from your files (inside the
  search index) are kept in Supabase until you delete the chat; the original files are not
  kept. There is no automatic expiry yet. Image Query and Text to Image save nothing.
- **Scanned PDFs** without a text layer are not supported (there is no OCR); if a
  question's answer sits in a scan or an image, the answer says it couldn't find it and
  names that as a likely reason.
- **Rate limits are in memory,** which is right for one Render instance; they reset when it
  restarts.
- **The keep-alive needs repository activity.** It runs daily and opens a GitHub issue if
  it fails (the database paused once in November 2026 when an every-3-days ping went
  unnoticed). GitHub disables scheduled workflows after 60 days without activity in the
  repository; if that happens, re-enable *Keep Supabase alive* in the Actions tab.
- **Database outages are survivable.** Answers are returned even when they can't be
  saved (the page says "Not saving this chat"), and follow-up questions use the index
  cached in memory.

## Roadmap

1. **Retrieval evaluation:** a labelled question set scored with recall@k and MRR on every
   change, to tune the fusion and the keep rule with numbers instead of judgement.
2. **Reranking** the fused candidates with a cross-encoder.
3. **Data retention:** expire conversations and indexes after a set time, and say so on
   the page.
4. **OCR for scanned PDFs.**
5. **Optional sign-in** to see the same history on several devices, keeping anonymous use
   as the default.

## Documentation

The index is [docs/README.md](docs/README.md).

- [docs/RAG_DEEP_DIVE.md](docs/RAG_DEEP_DIVE.md): RAG taught through this codebase, with a
  worked example and a glossary.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): request lifecycles, deployment and the
  security model.
- [docs/releases/](docs/releases/): release notes for [2.0.0](docs/releases/v2.0.0.md) and
  [2.0.1](docs/releases/v2.0.1.md).
- [SECURITY.md](SECURITY.md): reporting a vulnerability, secrets, and what is stored.
- [CONTRIBUTING.md](CONTRIBUTING.md): setup, tests, branch and commit style.

## Licence

[MIT](./LICENSE) © Siddhant Thakur
