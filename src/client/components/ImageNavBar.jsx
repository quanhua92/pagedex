import React, { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

const THUMB_WINDOW = 15; // thumbnails rendered on each side of the current image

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

  // The key listener is registered once and reads the latest render through a ref. Re-registering it
  // in an effect leaves a gap after the DOM updates where a fast key press would use the old index.
  const latestRef = useRef(null);
  latestRef.current = { index, last, active, go };
  useEffect(() => {
    const onKey = (e) => {
      const { index: cur, last: end, active: isActive, go: step } = latestRef.current;
      if (!isActive) return;
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      if (isTypingTarget(e.target) || document.querySelector(BLOCKING_UI)) return;
      let next = null;
      if (e.key === 'ArrowLeft') next = cur - 1;
      else if (e.key === 'ArrowRight') next = cur + 1;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = end;
      if (next === null) return;
      e.preventDefault();
      step(next);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Warm the browser cache for the neighbours so stepping feels instant.
  useEffect(() => {
    if (!rawUrl) return;
    for (const i of [index - 1, index + 1]) {
      if (i >= 0 && i <= last) new Image().src = rawUrl(items[i]);
    }
  }, [items, index]);

  const from = Math.max(0, index - THUMB_WINDOW);
  const to = Math.min(last, index + THUMB_WINDOW);
  const activeThumbRef = useRef(null);
  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    activeThumbRef.current?.scrollIntoView?.({
      inline: 'center',
      block: 'nearest',
      behavior: reduce ? 'auto' : 'smooth'
    });
  }, [index, items]);

  return (
    <div className="image-nav" role="toolbar" aria-label="Image navigation">
      {rawUrl && (
        <div className="image-nav-thumbs">
          {items.slice(from, to + 1).map((p, k) => {
            const i = from + k;
            const isCurrent = i === index;
            return (
              <button
                key={p}
                type="button"
                ref={isCurrent ? activeThumbRef : null}
                className={`image-nav-thumb${isCurrent ? ' active' : ''}`}
                aria-label={p.split('/').pop()}
                aria-current={isCurrent ? 'true' : undefined}
                title={p.split('/').pop()}
                tabIndex={isCurrent ? 0 : -1}
                onClick={() => go(i)}
              >
                <img
                  src={rawUrl(p)}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  onError={(e) => e.currentTarget.classList.add('broken')}
                />
              </button>
            );
          })}
        </div>
      )}
      <div className="image-nav-controls">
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
    </div>
  );
}
