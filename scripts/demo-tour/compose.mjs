// node scripts/demo-tour/compose.mjs <repo-root> <tour-dir> <output.mp4>
// Joins title cards, captions, and recorded frames into one chaptered MP4 using ffmpeg.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const [root, dir, output] = process.argv.slice(2);
if (!root || !dir || !output) {
  console.error('Usage: node compose.mjs <repo-root> <tour-dir> <output.mp4>');
  process.exit(1);
}

const CHAPTERS = [
  {
    id: '01',
    title: 'Reading and isolated diagrams',
    items: ['Local Markdown with wikilinks', 'Mermaid rendered inside a CSP-restricted frame']
  },
  {
    id: '02',
    title: 'Editing with unsaved-text protection',
    items: ['WYSIWYG and Raw Markdown modes', 'Auto-save flush and leave guards']
  },
  {
    id: '03',
    title: 'Tabs and Quick Switcher',
    items: ['Jump to files, headings, and commands', 'Per-tab scroll restore']
  },
  {
    id: '04',
    title: 'Settings and single-port workflow',
    items: ['Theme, typography, and layout controls', 'Zero-config local server']
  }
];

const css = `*{box-sizing:border-box;margin:0}
body{font-family:-apple-system,"Helvetica Neue",sans-serif;background:#111816;color:#e6ede9}
.card{width:1440px;height:900px;padding:150px 140px;display:flex;flex-direction:column;justify-content:center}
.logo{width:96px;height:96px;margin-bottom:32px}
.tag{font-size:24px;color:#8fe3c3;margin-bottom:18px}
h1{font-size:62px;line-height:1.12;margin-bottom:36px;color:#fff}
ul{padding-left:30px}li,p{font-size:28px;line-height:1.65;color:#c9d8d1}
.strip{width:1440px;height:60px;display:flex;align-items:center;justify-content:space-between;padding:0 24px;font-size:23px;font-weight:600}
.strip b{font-size:18px;font-weight:600;background:#126951;color:#fff;padding:7px 13px;border-radius:6px;white-space:nowrap}`;

const esc = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const logoPath = path.join(root, 'src/client/public/pagedex-logo.svg');
const logo = fs.existsSync(logoPath) ? fs.readFileSync(logoPath, 'utf8') : '';
const work = path.join(dir, 'work');
fs.rmSync(work, { recursive: true, force: true });
fs.mkdirSync(work, { recursive: true });

const ENCODE = [
  '-r', '30', '-c:v', 'libx264', '-preset', 'medium', '-crf', '19',
  '-pix_fmt', 'yuv420p', '-video_track_timescale', '30000'
];
const ffmpeg = (...args) =>
  execFileSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...args], { stdio: 'inherit' });
const seconds = (file) =>
  Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]));

async function main() {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const clips = [];
  const marks = [];
  let at = 0;

  async function picture(name, html, height = 900) {
    await page.setViewportSize({ width: 1440, height });
    await page.setContent(`<style>${css}</style>${html}`);
    const file = path.join(work, `${name}.png`);
    await page.screenshot({ path: file });
    return file;
  }
  function add(file) {
    clips.push(file);
    at += seconds(file);
  }
  async function card(name, html, length) {
    const file = path.join(work, `${name}.mp4`);
    const image = await picture(name, `<div class="card">${html}</div>`);
    const fade = `fade=in:0:d=0.4,fade=out:st=${length - 0.4}:d=0.4`;
    ffmpeg('-loop', '1', '-t', String(length), '-i', image, '-vf', fade, ...ENCODE, file);
    add(file);
  }

  async function film(chapter, label) {
    const { frames, notes, spans } = JSON.parse(fs.readFileSync(path.join(dir, `${chapter.id}.json`), 'utf8'));
    let n = 0;
    for (const span of spans) {
      const shown = frames.filter((f) => f.at >= span.from - 50 && f.at <= span.to);
      if (shown.length === 0) continue;
      const start = shown[0].at;
      const inside = notes.map((note) => note.at).filter((t) => t > start + 200 && t < span.to - 200);
      const cuts = [start, ...inside, span.to];
      for (let i = 0; i < cuts.length - 1; i++) {
        const [from, to] = [cuts[i], cuts[i + 1]];
        const note = notes.filter((x) => x.at <= from + 200).pop() ?? notes[0] ?? { text: chapter.title };
        const before = shown.filter((f) => f.at <= from).pop();
        const list = [
          ...(before ? [{ file: before.file, at: from }] : []),
          ...shown.filter((f) => f.at > from && f.at < to)
        ];
        if (list.length === 0) continue;
        const name = `${chapter.id}-${n++}`;
        const lines = list.map((f, k) => {
          const length = Math.max(0.05, ((list[k + 1]?.at ?? to) - f.at) / 1000);
          return `file '${path.join(dir, f.file)}'\nduration ${length.toFixed(4)}`;
        });
        lines.push(`file '${path.join(dir, list[list.length - 1].file)}'`);
        fs.writeFileSync(path.join(work, `${name}.txt`), `${lines.join('\n')}\n`);
        const caption = `<div class="strip"><span>${esc(note.text)}</span><b>${esc(label)}</b></div>`;
        const strip = await picture(name, caption, 60);
        const file = path.join(work, `${name}.mp4`);
        ffmpeg(
          '-f', 'concat', '-safe', '0', '-i', path.join(work, `${name}.txt`), '-i', strip,
          '-filter_complex', '[0:v]fps=30,scale=1440:840:out_range=tv,pad=1440:900:0:0[v];[v][1:v]overlay=0:840',
          '-t', Math.max(0.1, (to - from) / 1000).toFixed(3), ...ENCODE, file
        );
        add(file);
      }
    }
  }

  for (const [i, chapter] of CHAPTERS.entries()) {
    const part = `Part ${i + 1} of ${CHAPTERS.length}`;
    marks.push({ at, title: chapter.title });
    if (i === 0) {
      await card(
        'opening',
        `<div class="logo">${logo}</div><div class="tag">Feature tour</div><h1>PageDex</h1><p>Local-first Markdown viewer, editor, Git bridge, and MCP server.</p>`,
        3.5
      );
    }
    const items = chapter.items.map((item) => `<li>${esc(item)}</li>`).join('');
    await card(`title-${chapter.id}`, `<div class="tag">${part}</div><h1>${esc(chapter.title)}</h1><ul>${items}</ul>`, 3.5);
    await film(chapter, part);
  }
  await card('ending', `<div class="logo">${logo}</div><h1>PageDex</h1><p>npx pagedex</p>`, 3);
  await browser.close();

  fs.writeFileSync(path.join(work, 'all.txt'), clips.map((c) => `file '${c}'`).join('\n'));
  const chapters = marks.map((mark, i) => {
    const end = marks[i + 1]?.at ?? at;
    return `[CHAPTER]\nTIMEBASE=1/1000\nSTART=${Math.round(mark.at * 1000)}\nEND=${Math.round(end * 1000)}\ntitle=${mark.title}\n`;
  });
  fs.writeFileSync(path.join(work, 'chapters.txt'), `;FFMETADATA1\n${chapters.join('')}`);
  ffmpeg(
    '-f', 'concat', '-safe', '0', '-i', path.join(work, 'all.txt'), '-i', path.join(work, 'chapters.txt'),
    '-map_metadata', '1', '-map_chapters', '1', '-c', 'copy', '-movflags', '+faststart', output
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
