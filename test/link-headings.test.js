import test from 'node:test';
import assert from 'node:assert/strict';
import { hashOf, resolveRelative } from '../src/client/lib/paths.js';
import { renderMarkdownWithLinks } from '../src/client/lib/markdown.js';

const files = ['Note.md', 'dir/Other.md'];

test('hashOf normalises fragments', () => {
  assert.equal(hashOf('a.md#Hello%2C%20World'), 'hello-world');
  assert.equal(hashOf('#snake_case'), 'snake-case');
  assert.equal(hashOf('#'), '');
  assert.equal(hashOf('a.md'), '');
  assert.doesNotThrow(() => hashOf('#%E0%A4%A'));
});

test('resolveRelative strips the fragment and clamps ..', () => {
  assert.equal(resolveRelative('a/b.md', '../c.md#x'), 'c.md');
  assert.equal(resolveRelative('a/b.md', '../../../c.md'), 'c.md');
});

test('wikilink emits data-heading and keeps the alias as label', () => {
  const { renderedHtml } = renderMarkdownWithLinks('[[Note#Head|alias]] [[Note|a#b]]', 'x.md', files);
  assert.match(renderedHtml, /data-path="Note.md" data-heading="head">alias</);
  assert.match(renderedHtml, /data-heading="">a#b</);
});

test('data-heading cannot inject attributes', () => {
  const { renderedHtml } = renderMarkdownWithLinks('[[Note#a"onmouseover="x]]', 'x.md', files);
  assert.doesNotMatch(renderedHtml, /onmouseover="/);
});

test('wikilinks inside fenced code are untouched', () => {
  const { renderedHtml } = renderMarkdownWithLinks('```\n[[Note#H]]\n```', 'x.md', files);
  assert.doesNotMatch(renderedHtml, /class="wikilink"/);
});

for (const h of ["Don't Panic", 'Q&A', 'He said "hi"', 'a < b', 'Hello, World!', 'Café', '日本語']) {
  test(`wikilink heading matches the emitted heading id: ${h}`, () => {
    const { headings } = renderMarkdownWithLinks(`## ${h}\n`, 'Note.md', files);
    const { renderedHtml } = renderMarkdownWithLinks(`[[Note#${h}]]`, 'x.md', files);
    const dh = renderedHtml.match(/data-heading="([^"]*)"/)[1];
    assert.ok(dh, `empty data-heading for ${h}`);
    assert.ok(headings.some((x) => x.id === dh), `${h}: link ${dh} vs id ${headings[0].id}`);
  });
}
