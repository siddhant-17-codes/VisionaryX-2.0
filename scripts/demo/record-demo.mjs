// Records the README demo by driving VisionaryX in Chromium (method adapted from Reflect).
//
//   node record-demo.mjs                 live site, real models (costs quota, see README)
//   DEMO_MOCK=1 node record-demo.mjs     rehearsal: VX_BASE_URL is a local dev server and
//                                        every API call is answered by a fake, at no cost
//
// Writes to scripts/demo/output/<timestamp>/ (gitignored): the raw .webm, screenshots
// and timeline.json, which make-assets.mjs turns into the final video.
//
// Nothing goes on camera half-drawn: before each step the recorder waits for network
// idle, webfonts and every finite CSS animation. Headless Chromium draws no pointer,
// so an injected dot moves along eased paths and pulses on clicks.
//
// Every server round trip is bracketed by `wait:<name>` / `wait-end:<name>` marks, so
// the editor can cut the waiting (cold indexing, model calls) instead of speeding it up.
//
// Secret guard: every API response and the final page text are searched for the key
// and token values in backend/.env (never printed). A live run also deletes the
// conversations it created, through the API, after the video stops.

import { chromium } from 'playwright';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..');
const MOCK = !!process.env.DEMO_MOCK;
const BASE_URL = process.env.VX_BASE_URL ?? (MOCK ? 'http://localhost:5199' : 'https://visionaryx-dusky.vercel.app');
const API_URL = process.env.VX_API_URL ?? (MOCK ? 'http://localhost:8999' : 'https://visionaryx-backend.onrender.com');
const EX = (f) => join(REPO, 'examples', f);
const CHART = EX('lumen_ridge_harvest_chart.png');
const PDF_QUESTION = 'When will the new cold-storage building open, and what will it cost?';
const CHAT_MESSAGE = 'Explain retrieval-augmented generation in three short numbered steps.';
const IMAGE_QUESTION = 'Which year had the biggest harvest, and by how much?';
const IMAGE_PROMPT = 'A watercolour of an apple orchard at sunrise, with a small wooden cold-storage barn';
// A 1440×900 laptop screen at 1×: the video and the screenshots are 1440×900. The scale
// is forced on the browser itself (--force-device-scale-factor) because Playwright's
// emulated deviceScaleFactor does not reach its video. VX_SCALE draws it sharper.
const VIEWPORT = { width: 1440, height: 900 };
const SCALE = +(process.env.VX_SCALE ?? 1);
const FRAME = { width: VIEWPORT.width * SCALE, height: VIEWPORT.height * SCALE };
const HOLD_MS = 2500; // the only deliberate pauses: the hero, the PDF answer, the image answer, the generated image

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const OUT = join(HERE, 'output', stamp);
mkdirSync(OUT, { recursive: true });

const secrets = loadSecrets(join(REPO, 'backend', '.env'));
const secretHits = [];
const timeline = [];
const holds = [];
let t0 = 0;
const now = () => +((Date.now() - t0) / 1000).toFixed(2);
let phaseNo = 0;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// Advance the on-screen phase marker (five black/white cells = the phase in binary),
// wait two frames so it is painted, then record the event against that phase.
async function mark(page, event) {
  phaseNo += 1;
  await page.evaluate((n) => {
    const cells = document.getElementById('__demo_phase')?.children ?? [];
    for (let i = 0; i < cells.length; i++) cells[i].style.background = (n >> i) & 1 ? '#fff' : '#000';
    return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  }, phaseNo);
  timeline.push({ event, phase: phaseNo, seconds: now() });
}

function loadSecrets(envFile) {
  if (!existsSync(envFile)) return [];
  return readFileSync(envFile, 'utf8').split(/\r?\n/)
    .map((l) => l.match(/^\s*([A-Z_]*(?:KEY|TOKEN)[A-Z_]*)\s*=\s*(.+?)\s*$/))
    .filter(Boolean).map((m) => m[2]).filter((v) => v.length >= 12);
}

function checkForSecrets(where, text) {
  if (!text) return;
  if (secrets.some((s) => text.includes(s) || text.includes(s.slice(0, 16)))) secretHits.push(where);
}

// ── Settling ────────────────────────────────────────────────────────────────

async function settled(page) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.evaluate(async () => {
    await document.fonts.ready;
    const finite = document.getAnimations().filter((a) => {
      const t = a.effect?.getComputedTiming?.();
      return t && Number.isFinite(t.endTime);
    });
    await Promise.race([
      Promise.all(finite.map((a) => a.finished.catch(() => {}))),
      new Promise((r) => setTimeout(r, 4000)),
    ]);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
}

// ── The cursor ──────────────────────────────────────────────────────────────

const cursor = { x: VIEWPORT.width * 0.62, y: VIEWPORT.height * 0.7 };

async function ensureCursor(page) {
  await page.evaluate(({ x, y }) => {
    if (document.getElementById('__demo_cursor')) return;
    const style = document.createElement('style');
    style.textContent = `
      #__demo_cursor { position: fixed; left: 0; top: 0; width: 18px; height: 18px;
        margin: -9px 0 0 -9px; border-radius: 50%; pointer-events: none;
        z-index: 2147483647; background: rgba(252, 245, 239, 0.92);
        box-shadow: 0 0 0 2px rgba(8, 6, 14, 0.6), 0 2px 8px rgba(0, 0, 0, 0.4); }
      #__demo_cursor.hidden { display: none; }
      .__demo_pulse { position: fixed; width: 18px; height: 18px; margin: -9px 0 0 -9px;
        border-radius: 50%; pointer-events: none; z-index: 2147483646;
        border: 2px solid rgba(252, 245, 239, 0.9); animation: __demo_pulse 520ms ease-out forwards; }
      @keyframes __demo_pulse { from { transform: scale(1); opacity: 0.9; } to { transform: scale(3.2); opacity: 0; } }`;
    document.head.appendChild(style);
    const phase = document.createElement('div');
    phase.id = '__demo_phase';
    phase.style.cssText = 'position:fixed;right:0;bottom:0;width:50px;height:10px;display:flex;pointer-events:none;z-index:2147483647';
    for (let i = 0; i < 5; i++) {
      const cell = document.createElement('div');
      cell.style.cssText = 'width:10px;height:10px;background:#000';
      phase.appendChild(cell);
    }
    document.body.appendChild(phase);
    const dot = document.createElement('div');
    dot.id = '__demo_cursor';
    dot.style.transform = `translate(${x}px, ${y}px)`;
    document.body.appendChild(dot);
    window.addEventListener('mousemove', (e) => { dot.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`; }, true);
    window.addEventListener('mousedown', (e) => {
      const ring = document.createElement('div');
      ring.className = '__demo_pulse';
      ring.style.left = `${e.clientX}px`;
      ring.style.top = `${e.clientY}px`;
      document.body.appendChild(ring);
      setTimeout(() => ring.remove(), 600);
    }, true);
  }, cursor);
}

const setCursorHidden = (page, hidden) => page.evaluate((h) => {
  document.getElementById('__demo_cursor')?.classList.toggle('hidden', h);
  const marker = document.getElementById('__demo_phase');
  if (marker) marker.style.visibility = h ? 'hidden' : 'visible';
}, hidden);

async function glide(page, x, y, ms = 700) {
  await ensureCursor(page);
  const from = { ...cursor };
  const steps = Math.max(8, Math.round(ms / 16));
  for (let i = 1; i <= steps; i++) {
    const p = i / steps;
    const e = p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2;
    cursor.x = from.x + (x - from.x) * e;
    cursor.y = from.y + (y - from.y) * e;
    await page.mouse.move(cursor.x, cursor.y);
    await pause(16);
  }
}

async function glideTo(page, locator, ms = 700) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  await glide(page, box.x + box.width / 2, box.y + box.height / 2, ms);
}

async function clickAt(page, locator, ms = 700) {
  await glideTo(page, locator, ms);
  await pause(180);
  await page.mouse.down();
  await pause(90);
  await page.mouse.up();
}

async function typeNaturally(page, text) {
  for (const ch of text) {
    await page.keyboard.type(ch);
    await pause(28 + Math.random() * 40 + (ch === ' ' ? 30 : 0));
  }
}

// Smoothly bring an element to the middle of the screen (the workspace scrolls its
// content area, not the window, so this uses the element's own scrollIntoView).
async function bringIntoView(page, locator) {
  await locator.evaluate((el) => el.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  await pause(900);
}

// The settled moments before a hold (screenshot, layout checks) show the same picture as
// the hold, so a short drift of the cursor separates them: the hold alone is the pause.
async function hold(page, name) {
  await glide(page, cursor.x - 70, cursor.y + 40, 700);
  await mark(page, `hold:${name}`);
  const start = now();
  await pause(HOLD_MS);
  await mark(page, `hold-end:${name}`);
  holds.push({ name, start, end: now() });
}

async function shot(page, name) {
  await setCursorHidden(page, true);
  await page.screenshot({ path: join(OUT, name) });
  await setCursorHidden(page, false);
}

async function upload(page, zone, files) {
  const chooser = page.waitForEvent('filechooser');
  await clickAt(page, zone, 900);
  await (await chooser).setFiles(files);
}

// ── Rehearsal fakes (DEMO_MOCK=1 only) ──────────────────────────────────────

async function installMocks(page) {
  const chart = readFileSync(CHART).toString('base64');
  const sessions = [];
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
  const reply = (route, body, status = 200) => route.fulfill({
    status, contentType: 'application/json', body: JSON.stringify(body), headers: cors,
  });
  // Server-sent events, as the streaming routes send them (all at once is fine here).
  const events = (route, list) => route.fulfill({
    status: 200, contentType: 'text/event-stream', headers: cors,
    body: list.map(([name, data]) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`).join(''),
  });
  const PDF_ANSWER = 'The new cold-storage building is due to open on **1 September 2026**, in time for the 2026 harvest [1]. Its approved budget is **600,000 credits**: 410,000 for the building, 150,000 for the cooling system and 40,000 contingency [2]. The annual report adds that the co-op set aside the first 200,000 credits from 2025 results [3].';
  const CITES = [
    { number: 1, source: 'lumen_ridge_cold_storage_plan.docx', page: 0, section: 'Schedule', chunk: 'Schedule\n\nGroundworks start in March 2026. The building is due to open on 1 September 2026, in time for the 2026 harvest.', cited: true, match: 'both', strength: 1 },
    { number: 2, source: 'lumen_ridge_cold_storage_plan.docx', page: 0, section: 'Budget', chunk: 'Budget\n\nThe approved budget is 600,000 credits: 410,000 for the building, 150,000 for the cooling system and 40,000 contingency.', cited: true, match: 'both', strength: 0.95 },
    { number: 3, source: 'lumen_ridge_annual_report_2025.pdf', page: 3, section: null, chunk: 'Investment\n\nThe board set aside 200,000 credits from 2025 results towards the new cold-storage building.', cited: true, match: 'meaning', strength: 0.8 },
  ];
  const TRACE = { mode: 'hybrid', passages: [
    { ...CITES[0], kept: true }, { ...CITES[1], kept: true }, { ...CITES[2], kept: true },
    ...[[2, 'both', 0.7, true], [4, 'words', 0.6, true], [1, 'meaning', 0.55, false], [5, 'words', 0.45, false], [2, 'meaning', 0.4, false], [6, 'words', 0.3, false]]
      .map(([page, match, strength, kept]) => ({ source: 'lumen_ridge_annual_report_2025.pdf', page, section: null, number: null, match, strength, kept })),
  ] };
  const CHAT = '1. **Retrieve**: find the passages most relevant to the question.\n2. **Augment**: add them to the prompt as context.\n3. **Generate**: the model answers from that context, citing it.';
  await page.route(`${API_URL}/**`, async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (req.method() === 'OPTIONS') return reply(route, {});
    if (path === '/health') return reply(route, { status: 'ok' });
    if (path === '/api/generate/status') return reply(route, { available: true, resumes_at: null });
    if (path === '/api/status') return reply(route, { server: 'ok', history: 'ok', ai: { state: 'ok', since: null }, images: { state: 'ok', resumes_at: null } });
    if (path === '/api/sessions' && req.method() === 'GET') return reply(route, sessions);
    if (path === '/api/sessions' && req.method() === 'POST') {
      const s = { id: `mock-${sessions.length}`, title: 'New chat', mode: JSON.parse(req.postData()).mode,
        created_at: 'x', updated_at: 'x', messages: [], documents: [] };
      sessions.push(s);
      return reply(route, s);
    }
    if (path.startsWith('/api/sessions/')) return reply(route, { detail: 'not found' }, 404);
    await pause(path === '/api/pdf/sample' ? 1500 : 2500);
    if (path === '/api/pdf/sample') return reply(route, { session_id: 'idx', files_processed: 2, saved: true, skipped: [],
      files: ['lumen_ridge_annual_report_2025.pdf', 'lumen_ridge_cold_storage_plan.docx'], questions: [
      PDF_QUESTION, 'What were revenue and operating costs in 2025?', 'How much did the apple harvest grow compared with 2024?'] });
    if (path === '/api/pdf/query/stream') return events(route, [
      ['retrieval', TRACE], ['model', { model: 'gemini-2.5-flash' }], ['delta', { text: PDF_ANSWER }],
      ['done', { answer: PDF_ANSWER, citations: CITES, retrieval: TRACE, model: 'gemini-2.5-flash', kind: 'answer', saved: true }]]);
    if (path === '/api/chat/stream') return events(route, [
      ['model', { model: 'gemini-2.5-flash' }], ['delta', { text: CHAT }], ['done', { reply: CHAT, model: 'gemini-2.5-flash', saved: true }]]);
    if (path === '/api/image/query') return reply(route, { answer: '**2025** had the biggest harvest, at **1,870 tonnes**, up **200 tonnes** (about 12%) on 2024.', model: 'gemini-2.5-flash' });
    if (path === '/api/generate/image') return reply(route, { image_base64: chart });
    return reply(route, { detail: 'unmocked' }, 404);
  });
}

// ── The run ─────────────────────────────────────────────────────────────────

async function main() {
  const browser = await chromium.launch({
    executablePath: process.env.VX_CHROME || undefined,  // optional: use an installed Chrome
    args: [`--force-device-scale-factor=${SCALE}`, `--window-size=${VIEWPORT.width},${VIEWPORT.height}`] });

  // Wake the free backend first, off camera, so the recording never shows a cold start:
  // the workspace sidebar must say "Server awake" before anything is recorded.
  const warm = await browser.newContext({ viewport: null });
  const warmPage = await warm.newPage();
  if (MOCK) await installMocks(warmPage);
  await warmPage.goto(`${BASE_URL}/workspace/chat`, { waitUntil: 'load' });
  await warmPage.getByRole('status').filter({ hasText: 'Server awake' }).waitFor({ timeout: 240_000 });
  await warm.close();
  console.log('sidebar says "Server awake"; recording');
  const context = await browser.newContext({ viewport: null, recordVideo: { dir: OUT, size: FRAME } });
  t0 = Date.now();
  const page = await context.newPage();
  if (MOCK) await installMocks(page);

  const responseChecks = [];
  page.on('response', (res) => {
    if (!res.url().startsWith(API_URL)) return;
    responseChecks.push(res.text().then((b) => checkForSecrets(new URL(res.url()).pathname, b)).catch(() => {}));
  });
  const consoleErrors = [];
  page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));

  // 1. Landing: the hero (a page of the sample Word file, the cited figure marked, next
  // to the answer that cites it), then the samples through "Try it with sample files".
  await page.goto(BASE_URL, { waitUntil: 'load' });
  await settled(page);
  await ensureCursor(page);
  await mark(page, 'start');
  await shot(page, '01-landing.png');
  const clientId = await page.evaluate(() => localStorage.getItem('vx_client_id'));
  const hero = page.getByRole('figure', { name: 'An answer and the page it cites' });
  await glideTo(page, hero.locator('mark'), 1100);
  await glideTo(page, hero.getByText('600,000 credits', { exact: true }).last(), 900);
  await hold(page, 'hero');
  await clickAt(page, page.getByRole('link', { name: 'Try it with sample files' }), 1000);

  // 2. Documents: the two sample files, one question across both, a citation opened
  // beside the answer, then how the answer was found.
  await page.waitForURL('**/workspace/pdf');
  await mark(page, 'pdf');
  await mark(page, 'wait:samples');
  await page.getByPlaceholder('Ask about these files').waitFor({ timeout: 150_000 });
  await mark(page, 'wait-end:samples');
  await settled(page);
  const box = page.getByPlaceholder('Ask about these files');
  await clickAt(page, box, 900);
  await typeNaturally(page, PDF_QUESTION);
  await clickAt(page, page.getByRole('button', { name: 'Send message' }), 500);
  await mark(page, 'wait:pdf-answer');
  await page.getByRole('button', { name: /How this answer was found/ }).waitFor({ timeout: 120_000 });
  await page.waitForFunction(() => !document.querySelector('textarea')?.disabled, null, { timeout: 30_000 });
  await mark(page, 'wait-end:pdf-answer');
  await settled(page);
  // On a wide screen the first cited source opens beside the answer by itself; click
  // the last citation to show that one instead.
  const answerEl = page.locator('article[aria-busy="false"]').last();
  const cites = answerEl.getByRole('button', { name: /^Show source \d+$/ });
  const citeCount = await cites.count();
  console.log(`answer cites ${citeCount} source button(s)`);
  if (citeCount > 1) {
    await clickAt(page, cites.last(), 900);
    await settled(page);
    await glideTo(page, page.getByRole('complementary', { name: 'Source' }).locator('mark').first(), 900);
    await hold(page, 'source');
  }
  await clickAt(page, page.getByRole('button', { name: /How this answer was found/ }), 800);
  await settled(page);
  await bringIntoView(page, answerEl.locator('section').last());
  await glide(page, VIEWPORT.width * 0.42, VIEWPORT.height * 0.62, 700);
  await settled(page);
  await shot(page, '02-pdf-answer.png');
  await hold(page, 'pdf-answer');

  // 3. General chat: one message, an answer with a numbered list.
  await clickAt(page, page.getByRole('link', { name: 'Chat', exact: true }), 900);
  await page.waitForURL('**/workspace/chat');
  await settled(page);
  await mark(page, 'chat');
  await clickAt(page, page.getByPlaceholder('Ask VisionaryX anything…'), 800);
  await typeNaturally(page, CHAT_MESSAGE);
  await page.keyboard.press('Enter');
  await mark(page, 'wait:chat');
  // The input is disabled from send until the answer has finished streaming.
  await page.waitForFunction(() => document.querySelector('textarea')?.disabled, null, { timeout: 10_000 }).catch(() => {});
  await page.waitForFunction(() => !document.querySelector('textarea')?.disabled, null, { timeout: 120_000 });
  await mark(page, 'wait-end:chat');
  await pause(600);
  await mark(page, 'chat-read');
  // Read the answer: a slow sweep down its numbered list, so the frame never sits still.
  const answer = await page.locator('ol').last().boundingBox();
  if (answer) {
    await glide(page, answer.x + 40, answer.y + 8, 600);
    await glide(page, answer.x + Math.min(answer.width, 520), answer.y + answer.height - 6, 2200);
  }

  // 4. Images: a chart, one question.
  await clickAt(page, page.getByRole('link', { name: 'Images', exact: true }), 900);
  await page.waitForURL('**/workspace/image');
  await settled(page);
  await mark(page, 'image');
  await upload(page, page.getByRole('button', { name: 'Add an image' }), CHART);
  await settled(page);
  await clickAt(page, page.getByLabel('Question about the image'), 800);
  await typeNaturally(page, IMAGE_QUESTION);
  await clickAt(page, page.getByRole('button', { name: 'Ask about this image' }), 600);
  await mark(page, 'wait:image-answer');
  const imageAnswer = page.getByRole('region', { name: 'Answer' }).locator('article');
  await imageAnswer.waitFor({ timeout: 120_000 });
  await mark(page, 'wait-end:image-answer');
  await bringIntoView(page, imageAnswer);
  await pause(400);
  await settled(page);
  await shot(page, '03-image-query.png');
  await hold(page, 'image-answer');

  // 5. Generate: one prompt, one image.
  await clickAt(page, page.getByRole('link', { name: 'Generate', exact: true }), 900);
  await page.waitForURL('**/workspace/generate');
  await settled(page);
  await mark(page, 'generate');
  await clickAt(page, page.locator('textarea'), 800);
  await typeNaturally(page, IMAGE_PROMPT);
  await clickAt(page, page.getByRole('button', { name: 'Generate Image' }), 600);
  await mark(page, 'wait:generated');
  await page.getByAltText('generated').waitFor({ timeout: 150_000 });
  await mark(page, 'wait-end:generated');
  await bringIntoView(page, page.getByAltText('generated'));
  await settled(page);
  await shot(page, '04-text-to-image.png');
  await hold(page, 'generated');
  await glide(page, cursor.x + 90, cursor.y - 50, 800);  // the video ends on movement, after the full hold
  await mark(page, 'end');
  await pause(1000);

  checkForSecrets('page text', await page.locator('body').innerText());
  await Promise.all(responseChecks);
  const video = page.video();
  await context.close();
  await browser.close();

  // A live run removes everything it created (only this browser's own sessions).
  let cleanup = 'skipped (mock)';
  if (!MOCK && clientId) {
    const h = { 'X-Client-Id': clientId };
    const mine = await fetch(`${API_URL}/api/sessions`, { headers: h }).then((r) => r.json());
    for (const s of mine) await fetch(`${API_URL}/api/sessions/${s.id}`, { method: 'DELETE', headers: h });
    const left = await fetch(`${API_URL}/api/sessions`, { headers: h }).then((r) => r.json());
    cleanup = `deleted ${mine.length} session(s); ${left.length} left`;
  }

  writeFileSync(join(OUT, 'timeline.json'),
    JSON.stringify({ video: await video.path(), viewport: VIEWPORT, timeline, holds, consoleErrors, mock: MOCK }, null, 2));
  console.log(`output: ${OUT}`);
  console.log(`raw ≈ ${now().toFixed(1)}s; holds: ${holds.map((x) => `${x.name} ${(x.end - x.start).toFixed(1)}s`).join(', ')}; console errors: ${consoleErrors.length}`);
  console.log(`cleanup: ${cleanup}`);
  console.log(`secret guard: ${secretHits.length ? 'FOUND in ' + secretHits.join(', ') : `none of ${secrets.length} key/token values found in any API response or page text`}`);
  if (secretHits.length) process.exit(2);
}

main().catch((err) => {
  console.error('demo recording failed:', err.message);
  process.exit(1);
});
