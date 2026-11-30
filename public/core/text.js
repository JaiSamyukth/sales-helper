// Text helpers shared by the browser app and the Node tests.

export const STOPWORDS = new Set(`a about above after again all also am an and any are as at be because been before being
below between both but by can could did do does doing down during each few for from further get got had has have having he
her here hers him his how i if in into is it its just know let like me more most my no nor not now of off on once only or
other our ours out over own please really same say she should so some such than that the their theirs them then there these
they this those through to too under until up us very want wanted was we were what when where which while who whom why will
with would you your yours yeah yes okay ok right sure well um uh hmm actually basically exactly mean means tell said asked
asking ask question thing things something kind sort little bit lot going gonna wanna work works thats whats its im youre theyre dont doesnt isnt arent cant wont lets theres heres ive weve youve id youd hows wheres unk`.split(/\s+/));

/** Lowercase, drop apostrophes, turn everything that is not a letter or digit into a space. */
export function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function words(text) {
  const n = normalize(text);
  return n ? n.split(' ') : [];
}

/** A light stemmer: "detailing", "details", "detailed" all become "detail"; "pricing" and "prices" become "pric". */
export function stem(word) {
  let w = word;
  if (w.length <= 3) return w;
  if (w.endsWith('ies') && w.length > 4) w = w.slice(0, -3) + 'y';
  else if (w.endsWith('sses')) w = w.slice(0, -2);
  else if (w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us')) w = w.slice(0, -1);
  for (const suffix of ['ing', 'ed']) {
    if (w.endsWith(suffix) && w.length - suffix.length >= 3) {
      w = w.slice(0, -suffix.length);
      if (/([b-df-hj-np-tv-z])\1$/.test(w) && !/(ll|ss|zz)$/.test(w)) w = w.slice(0, -1);
      break;
    }
  }
  if (w.endsWith('e') && w.length > 3) w = w.slice(0, -1);
  return w;
}

/** The words that carry meaning, in order, without stopwords. */
export function contentWords(text) {
  return words(text).filter((w) => !STOPWORDS.has(w) && (w.length > 1 || /\d/.test(w)));
}

export function contentStems(text) {
  return contentWords(text).map(stem);
}
