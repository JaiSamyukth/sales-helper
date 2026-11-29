import MiniSearch from 'minisearch';
import { contentWords, contentStems, stem, STOPWORDS, normalize } from './text.js';

const tokenize = (text) => {
  const n = normalize(text);
  return n ? n.split(' ') : [];
};
const processTerm = (term) => (STOPWORDS.has(term) ? null : stem(term));

/** An in-memory index over sections. Searches take a few milliseconds. */
export function createIndex(sections) {
  const mini = new MiniSearch({
    fields: ['title', 'text'],
    idField: 'id',
    tokenize,
    processTerm,
    searchOptions: {
      boost: { title: 3 },
      prefix: (term) => term.length >= 3,
      fuzzy: (term) => (term.length >= 8 ? 2 : term.length >= 5 ? 1 : 0),
      combineWith: 'OR',
    },
  });
  mini.addAll(sections);
  const byId = new Map(sections.map((s) => [s.id, s]));
  const stemsById = new Map(sections.map((s) => [s.id, new Set(contentStems(`${s.title} ${s.text}`))]));
  const titleStemsById = new Map(sections.map((s) => [s.id, new Set(contentStems(s.title))]));

  /**
   * @returns {Array<{section, score:number, coverage:number, matched:string[], titleHit:boolean}>}
   *   coverage = share of the query's meaningful words found in that section
   */
  function search(query, limit = 6) {
    const queryStems = [...new Set(contentStems(query))];
    if (!queryStems.length) return [];
    return mini
      .search(contentWords(query).join(' '))
      .slice(0, limit)
      .map((r) => {
        const matched = [...new Set(r.queryTerms)];
        const titleHit = Object.values(r.match).some((fields) => fields.includes('title'));
        return {
          section: byId.get(r.id),
          score: r.score,
          coverage: Math.min(1, matched.length / queryStems.length),
          matched,
          // the words as they appear in the section, for highlighting
          terms: r.terms,
          titleHit,
        };
      });
  }

  /** Share of the meaningful words in `text` that appear in the given section. */
  function overlap(text, sectionId) {
    const stems = contentStems(text);
    const have = stemsById.get(sectionId);
    if (!stems.length || !have) return 0;
    return stems.filter((s) => have.has(s)).length / stems.length;
  }

  function inTitle(text, sectionId) {
    const have = titleStemsById.get(sectionId);
    return !!have && contentStems(text).some((s) => have.has(s));
  }

  return { search, overlap, inTitle, get: (id) => byId.get(id), size: sections.length };
}
