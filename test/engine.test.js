import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createIndex } from '../public/core/search.js';
import { createEngine, findQuestion } from '../public/core/engine.js';
import { sections } from './support/fixture.js';

const fresh = () => createEngine(createIndex(sections));
let n = 0;
const say = (engine, text, final = true) => engine.hear(text, { final, utteranceId: ++n });
const title = (engine) => sections.find((s) => s.id === engine.state.current)?.title;

test('finds the topic after a question phrase', () => {
  assert.equal(findQuestion('oh you want to know about detailing').query, 'detailing');
  assert.equal(findQuestion("what does the ceramic coating do").query, 'ceramic coating');
  assert.equal(findQuestion("what's the warranty").query, 'warranty');
  assert.equal(findQuestion('so about marketing').query, 'marketing');
  assert.equal(findQuestion('do you offer paint protection film').query, 'paint protection film');
});

test('stops collecting the topic once the answer begins', () => {
  assert.equal(findQuestion('you want to know about pricing so our basic package starts at').query, 'pricing');
  assert.equal(findQuestion('how much is the gold package well it is four thousand').query, 'gold package');
});

test('plain statements are not questions', () => {
  assert.equal(findQuestion('our basic package includes an exterior wash'), null);
  assert.equal(findQuestion('it takes about four hours'), null);
  assert.equal(findQuestion('how much you save depends on the package'), null);
});

test('a whole call: pricing, then detailing, then marketing', () => {
  const e = fresh();
  assert.equal(say(e, 'oh you want to know about pricing').action, 'switch');
  assert.equal(title(e), 'Pricing and Packages');
  assert.equal(say(e, 'sure you are asking about detailing').action, 'switch');
  assert.equal(title(e), 'Detailing');
  assert.equal(say(e, 'and what about marketing').action, 'switch');
  assert.equal(title(e), 'Marketing Support for Franchise Partners');
});

test('explaining the answer does not move the view, even when it names other topics', () => {
  const e = fresh();
  say(e, 'you want to know about pricing');
  for (const line of [
    'our basic package is one thousand nine hundred ninety nine',
    'the gold package includes detailing and wax',
    'and the platinum one includes detailing ceramic coating and paint protection film',
    'all prices include taxes',
  ]) {
    assert.notEqual(say(e, line).action, 'switch', line);
    assert.equal(title(e), 'Pricing and Packages', line);
  }
});

test('topics named in passing are offered as chips instead', () => {
  const e = fresh();
  say(e, 'you want to know about pricing');
  say(e, 'the gold package includes detailing and wax');
  assert.ok(e.state.chips.some((c) => c.section.title === 'Detailing'));
});

test('asking what a feature on the current page does switches to that feature', () => {
  const e = fresh();
  say(e, 'you want to know about pricing and features');
  assert.equal(title(e), 'Pricing and Packages');
  // "ceramic coating" is on the pricing page too, but the question is about the feature itself
  assert.equal(say(e, 'what does ceramic coating do').action, 'switch');
  assert.equal(title(e), 'Ceramic Coating');
});

test('a question about the topic already on screen stays put', () => {
  const e = fresh();
  say(e, 'you want to know about detailing');
  assert.equal(say(e, 'how long does the detailing take').action, 'stay');
  assert.equal(title(e), 'Detailing');
});

test('silence and filler change nothing', () => {
  const e = fresh();
  say(e, 'what about the warranty');
  for (const line of ['', 'um', 'yeah okay', 'right so']) assert.equal(say(e, line).action, 'none');
  assert.equal(title(e), 'Warranty and Support');
});

test('switches on the partial result, before the sentence is finished', () => {
  const e = fresh();
  const id = 'u1';
  assert.equal(e.hear('oh you want to', { utteranceId: id }).action, 'none');
  assert.equal(e.hear('oh you want to know about detail', { utteranceId: id }).action, 'switch');
  assert.equal(title(e), 'Detailing');
  // the same utterance arriving again, longer and then final, does not re-trigger
  assert.notEqual(e.hear('oh you want to know about detailing', { utteranceId: id }).action, 'switch');
  assert.notEqual(e.hear('oh you want to know about detailing', { utteranceId: id, final: true }).action, 'switch');
});

test('copes with slightly misheard words', () => {
  const e = fresh();
  assert.equal(say(e, 'what about the warrenty').action, 'switch');
  assert.equal(title(e), 'Warranty and Support');
});

test('with nothing on screen, the first topic you name shows up', () => {
  const e = fresh();
  assert.equal(say(e, 'ceramic coating', false).action, 'switch');
  assert.equal(title(e), 'Ceramic Coating');
});

test('top chip and back', () => {
  const e = fresh();
  say(e, 'you want to know about pricing');
  say(e, 'the gold package includes detailing and wax');
  assert.equal(e.takeTopChip().action, 'switch');
  assert.equal(title(e), 'Detailing');
  assert.equal(e.back().action, 'switch');
  assert.equal(title(e), 'Pricing and Packages');
});

test('an unknown topic leaves the view alone', () => {
  const e = fresh();
  say(e, 'you want to know about pricing');
  assert.notEqual(say(e, 'what about helicopter rentals').action, 'switch');
  assert.equal(title(e), 'Pricing and Packages');
});
