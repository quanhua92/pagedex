import { useEffect, useRef } from 'react';

const MIN_DX_PX = 50;
const AXIS_RATIO = 2; // |dx| must be at least 2x |dy|
const MAX_EDGE_PX = 120; // keep in sync with useEdgeSwipe: the drawer owns the screen edges
const EDGE_RATIO = 0.28;

/**
 * Horizontal swipe on `ref` calls onNext (swipe left) or onPrev (swipe right).
 * Ignores edge starts (drawer gestures), multi-finger touches and pinch-zoomed pages.
 */
export function useImageSwipe(ref, { onPrev, onNext, enabled = true }) {
  const cbRef = useRef({ onPrev, onNext });
  cbRef.current = { onPrev, onNext };

  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el) return undefined;
    let start = null;

    const onStart = (e) => {
      if (e.touches.length !== 1) {
        start = null;
        return;
      }
      const vw = document.documentElement.clientWidth || window.innerWidth;
      const edge = Math.min(MAX_EDGE_PX, Math.round(vw * EDGE_RATIO));
      const t = e.touches[0];
      const zoomed = (window.visualViewport?.scale ?? 1) > 1.01;
      if (zoomed || t.clientX <= edge || t.clientX >= vw - edge) {
        start = null;
        return;
      }
      start = { x: t.clientX, y: t.clientY };
    };
    const onEnd = (e) => {
      if (!start) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      start = null;
      if (Math.abs(dx) < MIN_DX_PX || Math.abs(dx) < Math.abs(dy) * AXIS_RATIO) return;
      if (dx < 0) cbRef.current.onNext?.();
      else cbRef.current.onPrev?.();
    };
    const onCancel = () => {
      start = null;
    };

    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchend', onEnd, { passive: true });
    el.addEventListener('touchcancel', onCancel, { passive: true });
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onCancel);
    };
  }); // re-attach each render: the target element mounts/unmounts with the view mode
}
