// Decides, for everything you say, whether to SWITCH to another answer, STAY, or just SUGGEST.
//
// Two signals only, no timers:
//   1. Does it sound like you are taking a question?  ("you want to know about ...", "what does ... do")
//   2. Is it about a different topic from the one on screen?
//
// A question about a different topic switches the view. Anything else leaves the view alone and,
// at most, adds a small suggestion chip.

import { words, STOPWORDS, contentStems } from './text.js';

// Written against normalized text: lowercase, no punctuation, apostrophes removed ("what's" -> "whats").
const CUES = [
  String.raw`(?:want|wanted|wants|wanna|like|need|needed|wish) to (?:know|hear|understand|learn|ask|see|talk|check)(?: more| something)?(?: about| on)?`,
  String.raw`(?:asking|asked|ask|curious|wondering|talking|enquiring|inquiring|question|questions|doubt|doubts|query)(?: is| was| me| us)? (?:about|regarding|on)`,
  String.raw`(?:tell|telling|explain|explaining|show|describe) (?:you|me|us)(?: more| a bit)? about`,
  String.raw`(?:explain|describe|define|clarify)`,
  String.raw`(?:whats|what is|what are|what was|what does|what do|what about|what exactly is|what exactly does|what kind of|what sort of)`,
  String.raw`how (?:much|many|long|often|soon)(?! (?:you|we|i|they)\b)`,
  String.raw`how (?:does|do|is|are|about|can|will|would|did)`,
  String.raw`(?:which|where|when|why|who) (?:is|are|does|do|can|will|would|did)`,
  String.raw`(?:do|does|can|could|will|would|is|are) (?:you|we|it|they|there|this|that|the)(?: guys| people)?(?: have| offer| provide| do| give| support| include)?`,
  String.raw`(?:so|okay|ok|now|and|right|alright|yes|yeah) (?:about|regarding|for|on|coming to)`,
  String.raw`(?:regarding|when it comes to|coming to|moving on to|moving to|speaking of|as for|in terms of|talking about|you mean|you said|you mentioned|you asked about|you asked)`,
  String.raw`(?:difference between|compared to|compare|versus)`,
];
const CUE_RE = new RegExp(String.raw`(?:^| )(?:${CUES.join('|')})(?= |$)`, 'g');

// Words that mean the question is over and the answer has begun.
const BREAK_WORDS = new Set(`so well because yes yeah sure okay ok right see basically actually we our ours i ill
  thats its it they theyre here heres let lets first`.split(/\s+/));
const MAX_QUERY_WORDS = 5;

/** Finds the last question in the text and returns the topic words that follow it, or null. */
export function findQuestion(text) {
  const normalized = words(text).join(' ');
  let found = null;
  CUE_RE.lastIndex = 0;
  for (let m = CUE_RE.exec(normalized); m; m = CUE_RE.exec(normalized)) {
    const after = normalized.slice(m.index + m[0].length).trim();
    const query = [];
    for (const w of after ? after.split(' ') : []) {
      if (query.length && BREAK_WORDS.has(w)) break;
      if (STOPWORDS.has(w)) continue;
      query.push(w);
      if (query.length >= MAX_QUERY_WORDS) break;
    }
    if (query.length) found = { cue: m[0].trim(), query: query.join(' ') };
    // Allow overlapping cues ("so about what does ...").
    CUE_RE.lastIndex = m.index + 1;
  }
  return found;
}

const CONFIDENT = 0.5;
const MAX_CHIPS = 4;

export function createEngine(index) {
  const state = { current: null, terms: [], history: [], chips: [] };
  let lastKey = '';

  const addChips = (results) => {
    for (const r of results) {
      if (!r || !r.section || r.section.id === state.current) continue;
      state.chips = state.chips.filter((c) => c.section.id !== r.section.id);
      state.chips.unshift({ section: r.section, terms: r.terms });
    }
    state.chips = state.chips.filter((c) => c.section.id !== state.current).slice(0, MAX_CHIPS);
  };

  const show = (section, terms, query) => {
    if (state.current && state.current !== section.id) state.history.push({ id: state.current, terms: state.terms });
    state.current = section.id;
    state.terms = terms || [];
    // Suggestions belonged to the previous answer; start clean for this one.
    state.chips = [];
    return { action: 'switch', section, terms: state.terms, query };
  };

  /**
   * Feed it what the speech engine heard.
   * @param {string} text  the utterance so far (partial) or the finished utterance (final)
   * @param {{final?:boolean, utteranceId?:number|string}} info
   */
  function hear(text, { final = false, utteranceId = 0 } = {}) {
    const question = findQuestion(text);

    if (question) {
      const key = `${utteranceId}|${question.query}`;
      if (key === lastKey) return { action: 'none' };
      lastKey = key;
      const results = index.search(question.query);
      const top = results[0];
      if (!top) return { action: 'none', query: question.query };
      if (top.section.id === state.current) {
        state.terms = top.terms;
        addChips(results.slice(1, 3).filter((r) => r.titleHit));
        return { action: 'stay', reason: 'same-topic', section: top.section, terms: top.terms, query: question.query };
      }
      if (top.coverage < CONFIDENT) {
        addChips([top]);
        return { action: 'suggest', query: question.query };
      }
      if (state.current) {
        // The section on screen already answers this just as well, and the other one is not
        // specifically *about* it: you are still on the same topic.
        const here = index.overlap(question.query, state.current);
        const moreSpecific = top.titleHit && !index.inTitle(question.query, state.current);
        if (here >= top.coverage && !moreSpecific) {
          addChips([top]);
          return { action: 'stay', reason: 'on-screen', query: question.query };
        }
      }
      const event = show(top.section, top.terms, question.query);
      addChips(results.slice(1, 3).filter((r) => r.coverage >= CONFIDENT));
      return event;
    }

    const stems = contentStems(text);
    if (!stems.length) return { action: 'none' };

    // Nothing on screen yet: there is no answer to protect, so show the best match straight away.
    if (!state.current) {
      const top = index.search(stems.slice(-6).join(' '))[0];
      if (top && (top.titleHit || top.matched.length >= 2)) return show(top.section, top.terms, text);
      return { action: 'none' };
    }

    // Talking without a question: never move the view. Offer other topics you named as chips.
    if (!final) return { action: 'none' };
    const results = index.search(text).filter((r) => r.section.id !== state.current);
    const offTopic = index.overlap(text, state.current) < 0.3;
    const offers = results.filter((r) => r.titleHit || (offTopic && r.matched.length >= 2)).slice(0, 2);
    if (!offers.length) return { action: 'none' };
    addChips(offers.reverse());
    return { action: 'suggest' };
  }

  /** Jump straight to a section (chip tap, hotkey, typed search). */
  function goTo(sectionId, terms) {
    const section = index.get(sectionId);
    if (!section) return { action: 'none' };
    if (section.id === state.current) return { action: 'stay', reason: 'same-topic', section, terms: state.terms };
    return show(section, terms);
  }

  function takeTopChip() {
    const chip = state.chips[0];
    return chip ? goTo(chip.section.id, chip.terms) : { action: 'none' };
  }

  function back() {
    const prev = state.history.pop();
    if (!prev) return { action: 'none' };
    const section = index.get(prev.id);
    if (!section) return { action: 'none' };
    const leaving = index.get(state.current);
    state.current = section.id;
    state.terms = prev.terms;
    if (leaving) addChips([{ section: leaving, terms: [] }]);
    return { action: 'switch', section, terms: prev.terms };
  }

  return { hear, goTo, takeTopChip, back, state };
}
