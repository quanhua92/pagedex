import React, { useEffect } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

const BLOCKING_UI = '.modal-backdrop, .switcher-backdrop, .sheet-backdrop, .lightbox-backdrop';

function isTypingTarget(el) {
  if (!el || !el.tagName) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

/**
 * Bottom bar for browsing images in one folder: prev / "3 / 24" / next.
 * Keys (←, →, Home, End) only act when this pane is active and nothing else has focus or a dialog open.
 */
export default function ImageNavBar({ items, index, onNavigate, active = true, rawUrl }) {
  const last = items.length - 1;
  const go = (i) => {
    if (i < 0 || i > last || i === index) return;
    onNavigate(items[i]);
  };

  useEffect(() => {
    if (!active) return undefined;
    const onKey = (e) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      if (isTypingTarget(e.target) || document.querySelector(BLOCKING_UI)) return;
      let next = null;
      if (e.key === 'ArrowLeft') next = index - 1;
      else if (e.key === 'ArrowRight') next = index + 1;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = last;
      if (next === null) return;
      e.preventDefault();
      go(next);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Warm the browser cache for the neighbours so stepping feels instant.
  useEffect(() => {
    if (!rawUrl) return;
    for (const i of [index - 1, index + 1]) {
      if (i >= 0 && i <= last) new Image().src = rawUrl(items[i]);
    }
  }, [items, index]);

  return (
    <div className="image-nav" role="toolbar" aria-label="Image navigation">
      <button
        type="button"
        className="image-nav-btn"
        aria-label="Previous image"
        title="Previous (←)"
        disabled={index <= 0}
        onClick={() => go(index - 1)}
      >
        <ChevronLeft size={18} strokeWidth={2} />
      </button>
      <span className="image-nav-count" aria-live="polite">
        {index + 1} / {items.length}
      </span>
      <button
        type="button"
        className="image-nav-btn"
        aria-label="Next image"
        title="Next (→)"
        disabled={index >= last}
        onClick={() => go(index + 1)}
      >
        <ChevronRight size={18} strokeWidth={2} />
      </button>
    </div>
  );
}
