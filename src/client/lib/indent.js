/**
 * Compute VS Code-style Tab / Shift+Tab indentation on a text buffer.
 * Returns { text, start, end } or null if no change is needed.
 */
export function applyTabIndent(text, start, end, shiftKey = false, indentUnit = '  ') {
  const isMultiLine = start !== end && text.slice(start, end).includes('\n');

  if (!shiftKey && !isMultiLine) {
    return {
      text: `${text.slice(0, start)}${indentUnit}${text.slice(end)}`,
      start: start + indentUnit.length,
      end: start + indentUnit.length
    };
  }

  const lineStart = text.lastIndexOf('\n', Math.max(0, start) - 1) + 1;
  const effectiveEnd = end > start && text[end - 1] === '\n' ? end - 1 : end;
  const nextNl = text.indexOf('\n', effectiveEnd);
  const lineEnd = nextNl === -1 ? text.length : nextNl;
  const lines = text.slice(lineStart, lineEnd).split('\n');

  if (shiftKey) {
    let firstRemoved = 0;
    let totalRemoved = 0;
    const nextLines = lines.map((line, idx) => {
      const m = line.match(/^(?:\t| {1,2})/);
      if (!m) return line;
      const n = m[0].length;
      if (idx === 0) firstRemoved = n;
      totalRemoved += n;
      return line.slice(n);
    });
    if (totalRemoved === 0) return null;
    const nextStart = Math.max(lineStart, start - firstRemoved);
    const nextEnd = Math.max(nextStart, end - totalRemoved);
    return {
      text: `${text.slice(0, lineStart)}${nextLines.join('\n')}${text.slice(lineEnd)}`,
      start: nextStart,
      end: nextEnd
    };
  }

  const nextLines = lines.map((line) => `${indentUnit}${line}`);
  return {
    text: `${text.slice(0, lineStart)}${nextLines.join('\n')}${text.slice(lineEnd)}`,
    start: start + indentUnit.length,
    end: end + lines.length * indentUnit.length
  };
}
