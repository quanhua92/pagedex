// Browser/phone Back button closes an open drawer, modal, or lightbox instead of leaving the page.
// Stacked overlays unwind in LIFO order, and closing via Esc/backdrop gives the history entry back.
import { useEffect, useRef } from 'react';

const layers = [];
let toUnwind = 0;
let listening = false;

const depthOf = (state) => (state && typeof state === 'object' ? Number(state.backCloses) || 0 : 0);

function onPop(event) {
  const depth = depthOf(event.state);
  for (const layer of [...layers].reverse()) {
    if (layer.depth <= depth || layer.popped) continue;
    layer.popped = true;
    layer.close();
  }
}

function unwind() {
  if (toUnwind <= 0) return;
  const count = toUnwind;
  toUnwind = 0;
  window.history.go(-count);
}

/**
 * Push a lightweight history entry while `open` is true so Back closes the overlay.
 * Preserves the current URL/hash and leaves real navigation entries untouched.
 */
export function useBackCloses(open, onClose) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    if (!listening) {
      listening = true;
      window.addEventListener('popstate', onPop);
    }

    const layer = { depth: 0, close: () => closeRef.current?.(), popped: false };
    if (toUnwind > 0) {
      toUnwind -= 1;
      layer.depth = Math.max(1, depthOf(window.history.state) - toUnwind);
    } else {
      layer.depth = depthOf(window.history.state) + 1;
      const baseState = window.history.state && typeof window.history.state === 'object' ? window.history.state : {};
      window.history.pushState({ ...baseState, backCloses: layer.depth }, '');
    }
    layers.push(layer);

    return () => {
      const idx = layers.indexOf(layer);
      if (idx !== -1) layers.splice(idx, 1);
      // If a real navigation (e.g. location.hash change) happened while open, the top entry
      // has depth 0, so leave it alone.
      if (!layer.popped && depthOf(window.history.state) > 0) {
        toUnwind += 1;
      }
      queueMicrotask(unwind);
    };
  }, [open]);
}
