import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { buildSections, toItems, groupLines } from '../public/core/sections.js';
import { createIndex } from '../public/core/search.js';

async function read(file) {
  const pdf = await getDocument({ data: new Uint8Array(fs.readFileSync(file)), verbosity: 0 }).promise;
  const pages = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    pages.push({ pageNumber: n, items: toItems(await page.getTextContent(), page.getViewport({ scale: 1 }).height) });
  }
  return buildSections({ name: 'sample-brochure.pdf', pages });
}

test('splits a real brochure PDF into one answer per heading', async () => {
  const sections = await read(new URL('../samples/sample-brochure.pdf', import.meta.url));
  const titles = sections.map((s) => s.title);
  for (const t of ['Pricing and Packages', 'Discounts', 'Detailing', 'Ceramic Coating', 'Paint Protection Film',
    'Marketing Support for Franchise Partners', 'Warranty and Support', 'Booking and Payment']) {
    assert.ok(titles.includes(t), `missing "${t}" in ${JSON.stringify(titles)}`);
  }
  const detailing = sections.find((s) => s.title === 'Detailing');
  assert.equal(detailing.page, 3);
  assert.match(detailing.text, /clay bar the paint/);
  assert.doesNotMatch(detailing.text, /liquid polymer/);
  assert.ok(detailing.box.y2 > detailing.box.y);
});

test('the brochure is searchable by what you would say', async () => {
  const index = createIndex(await read(new URL('../samples/sample-brochure.pdf', import.meta.url)));
  assert.equal(index.search('detailing')[0].section.title, 'Detailing');
  assert.equal(index.search('ceramic coding')[0].section.title, 'Ceramic Coating');
  assert.equal(index.search('fleet discount')[0].section.title, 'Discounts');
  assert.equal(index.search('how do I pay')[0].section.title, 'Booking and Payment');
});

test('text runs on the same line are joined, a page without headings becomes one answer', () => {
  const items = [
    { str: 'We wash', x: 10, y: 100, size: 10, width: 40 }, { str: 'cars daily.', x: 54, y: 100, size: 10, width: 50 },
    { str: 'Call us today.', x: 10, y: 114, size: 10, width: 60 },
  ];
  assert.deepEqual(groupLines(items).map((l) => l.text), ['We wash cars daily.', 'Call us today.']);
  const sections = buildSections({ name: 'a.pdf', pages: [{ pageNumber: 1, items }] });
  assert.equal(sections.length, 1);
  assert.equal(sections[0].text, 'We wash cars daily. Call us today.');
});
