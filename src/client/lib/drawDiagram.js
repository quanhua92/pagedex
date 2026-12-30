// Renders a Mermaid diagram inside a hidden iframe with a strict CSP (no image/network fetches)
// and guards against diagrams that hang or freeze the browser tab.
import diagramFrameUrl from './diagramFrame.js?worker&url';

const FROZEN_MS = 10_000;
const BUSY_MS = 2_000;
const TIMEOUT_MS = 15_000;
const FORGET_MS = 7 * 24 * 60 * 60 * 1000;

let ready = null;
let frameEl = null;
const drawing = new Set();
let answered = null;
let beforeBusy = null;

function openFrame() {
  return new Promise((resolve, reject) => {
    const app = window.location.origin;
    const policy = `default-src 'none'; script-src ${app}; style-src 'unsafe-inline'`;
    const frame = document.createElement('iframe');
    // Hidden with visibility:hidden (not display:none) so Mermaid can measure text bounding boxes.
    frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;visibility:hidden;pointer-events:none';
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    frame.srcdoc =
      `<!doctype html><meta http-equiv="Content-Security-Policy" content="${policy}">` +
      `<body><script type="module" src="${new URL(diagramFrameUrl, app).href}"></script></body>`;
    frame.onload = () => {
      const draw = frame.contentWindow?.drawDiagram;
      if (draw) {
        frameEl = frame;
        return resolve(draw);
      }
      frame.remove();
      reject(new DOMException('Failed to load diagram frame', 'NotLoaded'));
    };
    frame.onerror = () => {
      frame.remove();
      reject(new DOMException('Failed to load diagram frame', 'NotLoaded'));
    };
    document.body.append(frame);
  });
}

function resetFrame() {
  if (frameEl) {
    frameEl.remove();
    frameEl = null;
  }
  ready = null;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function pause() {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });
}

function markFor(source) {
  let sum = 0;
  for (let i = 0; i < source.length; i += 1) {
    sum = (sum * 31 + source.charCodeAt(i)) | 0;
  }
  return `pagedex:drawing:${source.length}:${sum >>> 0}`;
}

function age(mark) {
  try {
    const at = localStorage.getItem(mark);
    return at === null ? Infinity : Math.abs(Date.now() - Number(at));
  } catch {
    return Infinity;
  }
}

function froze(mark) {
  return age(mark) >= FROZEN_MS && age(mark) < FORGET_MS;
}

function storeMark(mark, at) {
  try {
    if (at === null) localStorage.removeItem(mark);
    else localStorage.setItem(mark, String(at));
  } catch {
    // Storage full or blocked
  }
}

function renewMarks() {
  const now = Date.now();
  const silence = answered === null ? 0 : now - answered;
  if (silence >= FROZEN_MS) drawing.clear();
  if (silence >= BUSY_MS) beforeBusy = answered;
  answered = document.hidden ? null : now;
  drawing.forEach((mark) => storeMark(mark, answered ?? beforeBusy));
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', renewMarks);
}

async function checkMark(mark) {
  const start = Date.now();
  const slowOnly = () => Date.now() - start > FROZEN_MS && age(mark) < BUSY_MS;
  while (age(mark) < FROZEN_MS && !slowOnly()) {
    await sleep(500);
  }
  if (froze(mark)) {
    throw new DOMException('This diagram previously froze the page', 'FrozeBefore');
  }
}

function withTimeout(promise, ms) {
  let timer = null;
  return Promise.race([
    promise.finally(() => clearTimeout(timer)),
    new Promise((_, reject) => {
      timer = setTimeout(() => {
        resetFrame();
        reject(new DOMException('Diagram timed out', 'TimeoutError'));
      }, ms);
    })
  ]);
}

/**
 * Render one Mermaid diagram in the isolated frame.
 * Throws `FrozeBefore` if this diagram previously froze the page (unless `anyway` is true),
 * or `TimeoutError` if rendering takes longer than 15 seconds.
 */
export async function drawDiagram(id, source, settings, { anyway = false } = {}) {
  ready ??= openFrame().catch((err) => {
    ready = null;
    throw err;
  });
  const draw = await ready;
  const mark = markFor(source);
  if (anyway) storeMark(mark, null);
  else await checkMark(mark);

  if (drawing.size === 0) answered = beforeBusy = null;
  drawing.add(mark);
  renewMarks();
  const timer = setInterval(renewMarks, 1000);
  try {
    await pause();
    return await withTimeout(draw(id, source, settings), TIMEOUT_MS);
  } finally {
    clearInterval(timer);
    renewMarks();
    if (drawing.delete(mark)) storeMark(mark, null);
  }
}
