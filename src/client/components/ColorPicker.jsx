import React, { useEffect, useRef, useState } from 'react';

function hsvToRgb(h, s, v) {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

function rgbToHex(r, g, b) {
  return `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
}

function hexToHsv(hex) {
  if (typeof hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(hex)) return { h: 0, s: 0, v: 1 };
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = 60 * (((g - b) / d) % 6);
    else if (max === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
  }
  if (h < 0) h += 360;
  return { h, s: max === 0 ? 0 : d / max, v: max };
}

export default function ColorPicker({ value, fallback, label = 'Color', onChange }) {
  const [open, setOpen] = useState(false);
  const [h, setH] = useState(0);
  const [s, setS] = useState(0);
  const [v, setV] = useState(1);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const triggerRef = useRef(null);
  const popoverRef = useRef(null);
  const canvasRef = useRef(null);
  const current = value || fallback;

  function openPicker() {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (rect) {
      const width = 232;
      const height = 300;
      setPos({
        left: Math.max(8, Math.min(window.innerWidth - width - 8, rect.left)),
        top: Math.max(8, Math.min(window.innerHeight - height - 8, rect.bottom + 8))
      });
    }
    const hsv = hexToHsv(current);
    setH(hsv.h);
    setS(hsv.s);
    setV(hsv.v);
    setOpen(true);
  }

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => {
      if (popoverRef.current?.contains(e.target) || triggerRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const size = canvas.width;
    const image = ctx.createImageData(size, size);
    const center = (size - 1) / 2;
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const dx = (x - center) / center;
        const dy = (y - center) / center;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const i = (y * size + x) * 4;
        if (dist > 1) {
          image.data[i + 3] = 0;
          continue;
        }
        const hue = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
        const [r, g, b] = hsvToRgb(hue, dist, 1);
        image.data[i] = r;
        image.data[i + 1] = g;
        image.data[i + 2] = b;
        image.data[i + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
  }, [open]);

  function emit(nextH, nextS, nextV) {
    const [r, g, b] = hsvToRgb(nextH, nextS, nextV);
    onChange(rgbToHex(r, g, b));
  }

  function pickFromPointer(e) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dx = (e.clientX - rect.left) / rect.width * 2 - 1;
    const dy = (e.clientY - rect.top) / rect.height * 2 - 1;
    const dist = Math.min(1, Math.hypot(dx, dy));
    const nextH = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
    setH(nextH);
    setS(dist);
    emit(nextH, dist, v);
  }

  const markerLeft = 50 + Math.cos((h * Math.PI) / 180) * s * 50;
  const markerTop = 50 + Math.sin((h * Math.PI) / 180) * s * 50;

  return (
    <div className="color-picker">
      <button
        ref={triggerRef}
        type="button"
        className="color-picker-trigger"
        aria-label={label}
        aria-expanded={open}
        onClick={() => (open ? setOpen(false) : openPicker())}
      >
        <span className="color-picker-swatch" style={{ background: current }} />
        <span>{value || 'Theme default'}</span>
      </button>
      {open && (
        <div
          ref={popoverRef}
          className="color-picker-popover"
          style={{ top: pos.top, left: pos.left }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="color-picker-wheel-wrap">
            <canvas
              ref={canvasRef}
              width={320}
              height={320}
              className="color-picker-wheel"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                pickFromPointer(e);
              }}
              onPointerMove={(e) => {
                if (e.buttons) pickFromPointer(e);
              }}
            />
            <span
              className="color-picker-marker"
              style={{ left: `${markerLeft}%`, top: `${markerTop}%` }}
            />
          </div>
          <label className="color-picker-brightness">
            <span>Brightness</span>
            <input
              type="range"
              min="20"
              max="100"
              value={Math.round(v * 100)}
              onChange={(e) => {
                const nextV = Number(e.target.value) / 100;
                setV(nextV);
                emit(h, s, nextV);
              }}
            />
          </label>
          <div className="color-picker-footer">
            <span className="color-picker-preview" style={{ background: current }} />
            <code>{current}</code>
          </div>
        </div>
      )}
    </div>
  );
}
