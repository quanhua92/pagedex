/**
 * Remember a reading position as "which block sat at the top of the viewport",
 * not as a pixel offset.
 *
 * A note re-renders from scratch every time its tab becomes active again, and
 * parts of it only reach their final size later: mermaid diagrams start as a
 * short code block and become a tall SVG, images have no intrinsic size until
 * they decode. A pixel offset saved against the settled layout therefore points
 * at a different paragraph while the note is still settling, and the browser's
 * own scroll anchoring then keeps that wrong paragraph in place.
 *
 * Anchoring to a block element survives those height changes, and re-aligning
 * whenever the note resizes keeps it correct until the layout stops moving.
 */

const ALIGN_FRAME_BUDGET = 90; // frames to wait for the note's DOM to appear (~1.5s)
const QUIET_MS = 1500; // release once the note has stopped resizing for this long
const SETTLE_MS = 6000; // hard cap, so we never hold the container for long
const USER_EVENTS = ['wheel', 'touchstart', 'keydown', 'mousedown'];

function docOf(el) {
  return el?.querySelector('.doc') || null;
}

function blocksOf(el) {
  const doc = docOf(el);
  return doc ? Array.from(doc.children) : [];
}

/**
 * Snapshot the current reading position of a scroll container.
 * Falls back to a plain pixel offset for views without block children
 * (raw source, images, tables).
 */
export function captureScrollAnchor(el) {
  if (!el) return null;
  const top = el.scrollTop;
  const containerTop = el.getBoundingClientRect().top;
  const blocks = blocksOf(el);
  for (let i = 0; i < blocks.length; i += 1) {
    const rect = blocks[i].getBoundingClientRect();
    if (rect.bottom > containerTop + 1) {
      // offset = how far into that block the viewport starts
      return { top, index: i, offset: containerTop - rect.top };
    }
  }
  return { top, index: -1, offset: 0 };
}

/**
 * Scroll so the remembered block sits back under the top of the viewport.
 * Returns true when the anchor could be honoured (or is pixel-only), false
 * only while the note's blocks are not in the DOM yet.
 */
export function applyScrollAnchor(el, anchor) {
  if (!el || !anchor) return false;
  if (anchor.index < 0) {
    el.scrollTop = anchor.top;
    return true;
  }
  const blocks = blocksOf(el);
  if (blocks.length === 0) {
    // Either the note has not rendered yet, or this view has no blocks at all
    // (raw source, media). Pixels are the best guess until blocks show up.
    el.scrollTop = anchor.top;
    return false;
  }
  // The note can have shrunk since it was left (edited on disk, changes discarded).
  const block = blocks[Math.min(anchor.index, blocks.length - 1)];
  const delta = block.getBoundingClientRect().top - el.getBoundingClientRect().top;
  el.scrollTop = Math.max(0, el.scrollTop + delta + anchor.offset);
  return true;
}

/**
 * Restore a position and hold it while the note settles.
 * Releases once the note has stopped resizing for QUIET_MS, and earlier on a
 * user gesture, on a scroll from somewhere else, or when `isStale()` reports a
 * newer load. SETTLE_MS is the hard cap. Returns a cancel function.
 */
export function restoreScrollAnchor(el, anchor, { isStale } = {}) {
  if (!el || !anchor) return () => {};

  let stopped = false;
  let frames = 0;
  let observed = null;
  let observer = null;
  let timer = null;
  let quietTimer = null;
  let lastTop = el.scrollTop;
  let lastHeight = el.scrollHeight;

  // The browser's own scroll anchoring reacts to the same reflows we do and
  // would otherwise preserve the wrong paragraph between our corrections.
  const previousOverflowAnchor = el.style.overflowAnchor;
  el.style.overflowAnchor = 'none';

  const stop = () => {
    if (stopped) return;
    stopped = true;
    observer?.disconnect();
    clearTimeout(timer);
    clearTimeout(quietTimer);
    el.style.overflowAnchor = previousOverflowAnchor;
    el.removeEventListener('scroll', onScroll);
    for (const name of USER_EVENTS) el.removeEventListener(name, stop);
  };

  // Let go once the note has been still for a while, so we are not holding the
  // container — and overruling other scrollers — for the whole hard cap.
  const waitForQuiet = () => {
    clearTimeout(quietTimer);
    quietTimer = setTimeout(stop, QUIET_MS);
  };

  // The note element is replaced when the view switches, so keep watching the current one.
  const observeDoc = () => {
    if (!observer) return;
    const doc = docOf(el);
    if (!doc || doc === observed) return;
    if (observed) observer.unobserve(observed);
    observer.observe(doc);
    observed = doc;
  };

  const realign = () => {
    observeDoc();
    applyScrollAnchor(el, anchor);
    lastTop = el.scrollTop;
    lastHeight = el.scrollHeight;
    waitForQuiet();
  };

  // Anything else that moves the view — an outline jump, a scroll-to-top button —
  // outranks the remembered position. A move that comes with a height change is
  // just the note settling, so that one is corrected instead of obeyed.
  const onScroll = () => {
    if (stopped) return;
    if (Math.abs(el.scrollTop - lastTop) <= 1) return;
    if (el.scrollHeight !== lastHeight) {
      realign();
      return;
    }
    stop();
  };

  if (typeof ResizeObserver === 'function') {
    observer = new ResizeObserver(() => {
      if (stopped) return;
      if (isStale?.()) {
        stop();
        return;
      }
      realign();
    });
  }

  const tick = () => {
    if (stopped) return;
    if (isStale?.()) {
      stop();
      return;
    }
    observeDoc();
    const aligned = applyScrollAnchor(el, anchor);
    lastTop = el.scrollTop;
    lastHeight = el.scrollHeight;
    frames += 1;
    if (frames >= ALIGN_FRAME_BUDGET) return;
    // Once aligned, the ResizeObserver takes over and re-aligns on every reflow.
    if (!aligned || !observer) requestAnimationFrame(tick);
  };

  for (const name of USER_EVENTS) el.addEventListener(name, stop, { passive: true });
  el.addEventListener('scroll', onScroll, { passive: true });
  timer = setTimeout(stop, SETTLE_MS);
  waitForQuiet();
  // Align in the caller's own frame: waiting for the next one paints the top of
  // the note first, which reads as a flash on a slow device.
  tick();

  return stop;
}
