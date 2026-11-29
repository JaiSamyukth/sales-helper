// Turns the raw text of PDF pages into "answers": a heading plus the text under it.

const MAX_SECTION_WORDS = 220;

/** Converts pdf.js text content into simple text runs with a top-left origin. */
export function toItems(textContent, pageHeight) {
  return textContent.items.filter((it) => it.str !== undefined).map((it) => {
    const size = Math.hypot(it.transform[2], it.transform[3]) || it.height || 10;
    return { str: it.str, x: it.transform[4], y: pageHeight - it.transform[5] - size, size, width: it.width };
  });
}

/**
 * @param {Array<{str:string,x:number,y:number,size:number,width?:number}>} items  text runs in reading order (y grows downward)
 * @returns {Array<{text:string,size:number,x:number,y:number,x2:number,y2:number}>}
 */
export function groupLines(items) {
  const lines = [];
  let line = null;
  for (const it of items) {
    const str = it.str;
    if (!str || !str.trim()) continue;
    const size = it.size || 10;
    const sameLine = line && Math.abs(it.y - line.y) < Math.max(line.size, size) * 0.5 && it.x >= line.x - 2;
    if (!sameLine) {
      line = { text: '', size, x: it.x, y: it.y, x2: it.x, y2: it.y + size, chars: 0, sizeSum: 0 };
      lines.push(line);
    }
    const gap = line.text && !line.text.endsWith(' ') && !str.startsWith(' ') && it.x - line.x2 > size * 0.15;
    line.text += (gap ? ' ' : '') + str;
    line.sizeSum += size * str.length;
    line.chars += str.length;
    line.size = line.sizeSum / line.chars;
    line.x2 = Math.max(line.x2, it.x + (it.width || 0));
    line.y2 = Math.max(line.y2, it.y + size);
  }
  for (const l of lines) l.text = l.text.replace(/\s+/g, ' ').trim();
  return lines.filter((l) => l.text);
}

function bodySize(lines) {
  const weight = new Map();
  for (const l of lines) {
    const key = Math.round(l.size * 2) / 2;
    weight.set(key, (weight.get(key) || 0) + l.text.length);
  }
  let best = 10;
  let bestWeight = -1;
  for (const [size, w] of weight) if (w > bestWeight) [best, bestWeight] = [size, w];
  return best;
}

function isHeading(line, body) {
  const wordCount = line.text.split(' ').length;
  if (wordCount > 12 || line.text.length < 3) return false;
  if (!/\p{L}/u.test(line.text)) return false;
  if (line.size >= body * 1.15) return true;
  const letters = line.text.replace(/[^\p{L}]/gu, '');
  return letters.length >= 4 && letters === letters.toUpperCase() && wordCount <= 8 && !/[.,;]$/.test(line.text);
}

function splitLong(section) {
  const all = section.text.split(' ');
  if (all.length <= MAX_SECTION_WORDS) return [section];
  const parts = [];
  for (let i = 0; i < all.length; i += MAX_SECTION_WORDS) {
    parts.push({ ...section, text: all.slice(i, i + MAX_SECTION_WORDS).join(' '), part: parts.length + 1 });
  }
  return parts;
}

/**
 * @param {{name:string, pages:Array<{pageNumber:number, items:Array}>}} doc
 * @returns {Array<{id:string, doc:string, page:number, title:string, text:string, box:{x:number,y:number,x2:number,y2:number}|null}>}
 */
export function buildSections(doc) {
  const perPage = doc.pages.map((p) => ({ page: p.pageNumber, lines: groupLines(p.items) }));
  const body = bodySize(perPage.flatMap((p) => p.lines));
  const out = [];
  for (const { page, lines } of perPage) {
    let current = null;
    const pageSections = [];
    const open = (title, line) => {
      current = { doc: doc.name, page, title, text: '', box: { x: line.x, y: line.y, x2: line.x2, y2: line.y2 } };
      pageSections.push(current);
    };
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (isHeading(line, body)) {
        // Two heading lines in a row, in the same type size, are one wrapped heading.
        const prev = lines[i - 1];
        if (current && !current.text && prev && isHeading(prev, body) && Math.abs(prev.size - line.size) < line.size * 0.05) {
          current.title += ' ' + line.text;
        } else {
          open(line.text, line);
          continue;
        }
      } else {
        if (!current) open(line.text.split(' ').slice(0, 8).join(' '), line);
        current.text += (current.text ? ' ' : '') + line.text;
      }
      current.box.x = Math.min(current.box.x, line.x);
      current.box.y = Math.min(current.box.y, line.y);
      current.box.x2 = Math.max(current.box.x2, line.x2);
      current.box.y2 = Math.max(current.box.y2, line.y2);
    }
    for (const s of pageSections) {
      // A heading with nothing under it (a cover title, say) is still worth finding by its title.
      if (!s.text) s.text = s.title;
      out.push(...splitLong(s));
    }
  }
  return out.map((s, i) => ({ ...s, id: `${doc.name}#${i}` }));
}
