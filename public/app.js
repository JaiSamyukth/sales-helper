import * as pdfjs from '/vendor/pdf.mjs';
import { buildSections, toItems } from './core/sections.js';
import { createIndex } from './core/search.js';
import { createEngine, findQuestion } from './core/engine.js';
import { stem, normalize } from './core/text.js';

pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.mjs';

const $ = (id) => document.getElementById(id);
const els = {
  mic: $('mic'), micLabel: $('micLabel'), level: $('level'), search: $('search'), model: $('model'),
  docsBtn: $('docsBtn'), docCount: $('docCount'), docsPanel: $('docsPanel'), file: $('file'), notice: $('notice'),
  chips: $('chips'), empty: $('empty'), answer: $('answer'), aDoc: $('aDoc'), aPage: $('aPage'), aTitle: $('aTitle'),
  aText: $('aText'), pageWrap: $('pageWrap'), pageBox: $('pageBox'), page: $('page'), hl: $('hl'), heard: $('heard'),
};

// ---------------------------------------------------------------- brochures

/** name -> { name, pdf, sections, pages, imagePages } */
const docs = new Map();
let index = createIndex([]);
let engine = createEngine(index);

const db = new Promise((resolve, reject) => {
  const req = indexedDB.open('sales-helper', 1);
  req.onupgradeneeded = () => req.result.createObjectStore('pdfs', { keyPath: 'name' });
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
const store = async (mode, fn) => {
  const d = await db;
  return new Promise((resolve, reject) => {
    const tx = d.transaction('pdfs', mode);
    const req = fn(tx.objectStore('pdfs'));
    tx.oncomplete = () => resolve(req && req.result);
    tx.onerror = () => reject(tx.error);
  });
};

async function readPdf(name, data) {
  const pdf = await pdfjs.getDocument({
    data: new Uint8Array(data), cMapUrl: '/vendor/cmaps/', cMapPacked: true, standardFontDataUrl: '/vendor/standard_fonts/',
  }).promise;
  const pages = [];
  let imagePages = 0;
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const view = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const items = toItems(content, view.height);
    if (!items.some((it) => it.str.trim())) imagePages++;
    pages.push({ pageNumber: n, items });
  }
  return { name, pdf, sections: buildSections({ name, pages }), pages: pdf.numPages, imagePages };
}

function rebuild() {
  const sections = [...docs.values()].flatMap((d) => d.sections);
  const keep = engine.state.current;
  index = createIndex(sections);
  engine = createEngine(index);
  if (keep && index.get(keep)) engine.goTo(keep);
  else showNothing();
  els.docCount.textContent = docs.size;
  els.empty.hidden = docs.size > 0 && !!engine.state.current;
  if (docs.size && !engine.state.current) {
    els.empty.querySelector('h1').textContent = 'Ready. Just talk.';
    els.empty.querySelector('p').textContent = `Repeat the client's question out loud ("you want to know about…", "what does … do") and the answer appears here.`;
  } else if (!docs.size) {
    els.empty.querySelector('h1').textContent = 'Drop your brochures here';
  }
  const scanned = [...docs.values()].filter((d) => d.imagePages);
  els.notice.hidden = !scanned.length;
  els.notice.textContent = scanned.length
    ? `Some pages are pictures with no text and cannot be searched: ${scanned.map((d) => `${d.name} (${d.imagePages} of ${d.pages} pages)`).join(', ')}.`
    : '';
  renderDocs();
  renderChips();
}

async function addFiles(files) {
  for (const file of files) {
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') continue;
    try {
      const data = await file.arrayBuffer();
      docs.set(file.name, await readPdf(file.name, data.slice(0)));
      await store('readwrite', (s) => s.put({ name: file.name, data }));
    } catch (err) {
      console.error(err);
      alert(`Could not read ${file.name}: ${err.message}`);
    }
  }
  rebuild();
}

async function removeDoc(name) {
  docs.delete(name);
  rebuild();
  await store('readwrite', (s) => s.delete(name));
}

function renderDocs() {
  els.docsPanel.replaceChildren();
  if (!docs.size) {
    const p = document.createElement('div');
    p.className = 'none';
    p.textContent = 'No brochures yet. Use "Add PDFs" or drop files anywhere.';
    return els.docsPanel.append(p);
  }
  for (const d of docs.values()) {
    const row = document.createElement('div');
    row.className = 'row';
    const name = document.createElement('span');
    name.textContent = d.name;
    const info = document.createElement('small');
    info.textContent = `${d.pages} pages · ${d.sections.length} topics`;
    const del = document.createElement('button');
    del.textContent = 'Remove';
    del.onclick = () => removeDoc(d.name);
    row.append(name, info, del);
    els.docsPanel.append(row);
  }
}

// ---------------------------------------------------------------- showing answers

function highlight(target, text, terms) {
  const want = new Set(terms || []);
  target.replaceChildren();
  for (const piece of text.split(/(\s+)/)) {
    const key = normalize(piece);
    if (key && key.split(' ').some((w) => want.has(stem(w)) || want.has(w))) {
      const m = document.createElement('mark');
      m.textContent = piece;
      target.append(m);
    } else target.append(piece);
  }
}

let renderJob = 0;
let renderTask = null;
async function renderPage(section) {
  const doc = docs.get(section.doc);
  if (!doc) return;
  const job = ++renderJob;
  if (renderTask) renderTask.cancel();
  const page = await doc.pdf.getPage(section.page);
  if (job !== renderJob) return;
  const base = page.getViewport({ scale: 1 });
  const cssWidth = Math.max(280, els.pageBox.clientWidth);
  const scale = (cssWidth / base.width) * Math.min(2, window.devicePixelRatio || 1);
  const view = page.getViewport({ scale });
  // Draw off screen and swap in, so the old page stays visible until the new one is ready.
  const canvas = document.createElement('canvas');
  canvas.width = view.width;
  canvas.height = view.height;
  renderTask = page.render({ canvasContext: canvas.getContext('2d'), viewport: view });
  try { await renderTask.promise; } catch { return; }
  if (job !== renderJob) return;
  els.page.width = view.width;
  els.page.height = view.height;
  els.page.getContext('2d').drawImage(canvas, 0, 0);
  const b = section.box;
  if (b) {
    const k = cssWidth / base.width;
    const pad = 6;
    Object.assign(els.hl.style, {
      display: 'block', left: `${Math.max(0, b.x * k - pad)}px`, top: `${Math.max(0, b.y * k - pad)}px`,
      width: `${(b.x2 - b.x) * k + pad * 2}px`, height: `${(b.y2 - b.y) * k + pad * 2}px`,
    });
    els.pageWrap.scrollTop = Math.max(0, b.y * k - 60);
  } else els.hl.style.display = 'none';
}

function showNothing() {
  els.answer.hidden = true;
  els.pageWrap.hidden = true;
  els.empty.hidden = false;
}

function apply(event) {
  if (event.action === 'switch') {
    const s = event.section;
    els.empty.hidden = true;
    els.answer.hidden = false;
    els.pageWrap.hidden = false;
    els.aDoc.textContent = s.doc.replace(/\.pdf$/i, '');
    els.aPage.textContent = `Page ${s.page}`;
    els.aTitle.textContent = s.title;
    highlight(els.aText, s.text === s.title ? '' : s.text, event.terms);
    els.answer.scrollTop = 0;
    els.answer.classList.remove('flash');
    void els.answer.offsetWidth;
    els.answer.classList.add('flash');
    renderPage(s);
  } else if (event.action === 'stay' && event.reason === 'same-topic' && event.terms) {
    const s = event.section;
    highlight(els.aText, s.text === s.title ? '' : s.text, event.terms);
  }
  renderChips();
}

function renderChips() {
  els.chips.replaceChildren();
  engine.state.chips.forEach((chip, i) => {
    const b = document.createElement('button');
    b.className = 'chip';
    const key = document.createElement('kbd');
    key.textContent = i + 1;
    const label = document.createElement('span');
    label.textContent = chip.section.title;
    const page = document.createElement('small');
    page.textContent = `p. ${chip.section.page}`;
    b.append(key, label, page);
    b.onclick = () => apply(engine.goTo(chip.section.id, chip.terms));
    els.chips.append(b);
  });
}

// ---------------------------------------------------------------- listening

const mic = { ctx: null, stream: null, node: null, model: null, recognizer: null, wanted: true, lastChunk: 0, starting: false, utterance: 1 };
window.__mic = mic;

function setMic(state, label) {
  els.mic.dataset.state = state;
  els.micLabel.textContent = label;
}

function showHeard(text, final) {
  els.heard.replaceChildren();
  if (!text) return;
  const bdi = document.createElement('bdi');
  const q = findQuestion(text);
  if (q) bdi.className = 'q';
  bdi.textContent = text;
  els.heard.append(bdi);
  els.heard.style.opacity = final ? 0.6 : 1;
}

function onSpeech(text, final) {
  if (text) {
    showHeard(text, final);
    apply(engine.hear(text, { final, utteranceId: mic.utterance }));
  }
  if (final) mic.utterance++;
}

async function loadModel(file) {
  if (mic.recognizer) mic.recognizer.remove();
  if (mic.model) mic.model.terminate();
  mic.recognizer = null;
  setMic('loading', 'Loading speech model…');
  mic.model = await Vosk.createModel(`/models/${file}`);
  mic.model.setLogLevel(-1);
}

function newRecognizer() {
  if (mic.recognizer) mic.recognizer.remove();
  const rec = new mic.model.KaldiRecognizer(mic.ctx.sampleRate);
  rec.on('partialresult', (m) => onSpeech(m.result.partial, false));
  rec.on('result', (m) => onSpeech(m.result.text, true));
  mic.recognizer = rec;
}

function stopAudio() {
  if (mic.node) { mic.node.port.onmessage = null; mic.node.disconnect(); }
  if (mic.stream) mic.stream.getTracks().forEach((t) => { t.onended = null; t.stop(); });
  if (mic.ctx) mic.ctx.close().catch(() => {});
  mic.node = mic.stream = mic.ctx = null;
  els.level.style.width = '0';
}

async function startAudio() {
  if (mic.starting || !mic.model) return;
  mic.starting = true;
  try {
    stopAudio();
    mic.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    });
    mic.ctx = new AudioContext({ sampleRate: 16000 });
    await mic.ctx.audioWorklet.addModule('mic-worklet.js');
    newRecognizer();
    mic.node = new AudioWorkletNode(mic.ctx, 'mic-chunks');
    mic.node.port.onmessage = (e) => {
      mic.lastChunk = performance.now();
      const samples = e.data;
      let peak = 0;
      for (let i = 0; i < samples.length; i += 8) peak = Math.max(peak, Math.abs(samples[i]));
      els.level.style.width = `${Math.min(100, peak * 300)}%`;
      if (mic.recognizer) mic.recognizer.acceptWaveformFloat(samples, mic.ctx.sampleRate);
    };
    mic.ctx.createMediaStreamSource(mic.stream).connect(mic.node);
    // If the microphone is unplugged or taken away, start again on whatever is available.
    mic.stream.getAudioTracks()[0].onended = () => mic.wanted && startAudio();
    mic.ctx.onstatechange = () => { if (mic.wanted && mic.ctx && mic.ctx.state === 'suspended') mic.ctx.resume(); };
    mic.lastChunk = performance.now();
    if (mic.ctx.state === 'suspended') {
      await mic.ctx.resume().catch(() => {});
    }
    if (mic.ctx.state === 'running') setMic('listening', 'Listening');
    else setMic('paused', 'Click to start listening');
    keepAwake();
  } catch (err) {
    console.error(err);
    const denied = err && (err.name === 'NotAllowedError' || err.name === 'SecurityError');
    setMic('error', denied ? 'Microphone blocked: allow it, then click' : 'No microphone: click to retry');
  } finally {
    mic.starting = false;
  }
}

// Keeps it listening for the whole call: if audio stops arriving for any reason, start it again.
setInterval(() => {
  if (!mic.wanted || mic.starting || !mic.model) return;
  if (!mic.ctx) return void startAudio();
  if (mic.ctx.state === 'suspended') mic.ctx.resume().catch(() => {});
  else if (performance.now() - mic.lastChunk > 3000) startAudio();
}, 2000);

let wakeLock = null;
async function keepAwake() {
  try {
    if (mic.wanted && 'wakeLock' in navigator && document.visibilityState === 'visible' && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    }
  } catch { /* not allowed right now; try again when the page is visible */ }
}
document.addEventListener('visibilitychange', keepAwake);
navigator.mediaDevices.addEventListener?.('devicechange', () => {
  if (mic.wanted && (!mic.stream || mic.stream.getAudioTracks()[0]?.readyState !== 'live')) startAudio();
});

els.mic.onclick = () => {
  if (els.mic.dataset.state === 'listening') {
    mic.wanted = false;
    stopAudio();
    wakeLock?.release();
    setMic('paused', 'Paused: click to listen');
  } else if (mic.model) {
    mic.wanted = true;
    startAudio();
  }
};

async function initSpeech() {
  const files = await (await fetch('/api/models')).json();
  if (!files.length) {
    setMic('error', 'Speech model missing: run setup');
    return;
  }
  const names = { 'en-in.tar.gz': 'English (India)', 'en-us.tar.gz': 'English (US)' };
  for (const f of files) els.model.add(new Option(names[f] || f.replace('.tar.gz', ''), f));
  const saved = localStorage.getItem('model');
  els.model.value = files.includes(saved) ? saved : files.includes('en-us.tar.gz') ? 'en-us.tar.gz' : files[0];
  els.model.onchange = async () => {
    localStorage.setItem('model', els.model.value);
    stopAudio();
    await loadModel(els.model.value);
    if (mic.wanted) startAudio();
  };
  try {
    await loadModel(els.model.value);
    await startAudio();
  } catch (err) {
    console.error(err);
    setMic('error', 'Speech model failed to load');
  }
}

// ---------------------------------------------------------------- typing, keys, drag and drop

els.search.addEventListener('input', () => {
  const results = index.search(els.search.value, 5);
  engine.state.chips = results.filter((r) => r.section.id !== engine.state.current).slice(0, 4)
    .map((r) => ({ section: r.section, terms: r.terms }));
  renderChips();
});
els.search.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    const top = index.search(els.search.value, 1)[0];
    if (top) apply(engine.goTo(top.section.id, top.terms));
    els.search.value = '';
    els.search.blur();
  } else if (e.key === 'Escape') {
    els.search.value = '';
    els.search.blur();
  }
});

let ctrlAlone = false;
document.addEventListener('keydown', (e) => {
  ctrlAlone = e.code === 'ControlRight' && !e.repeat;
  if (e.target === els.search || e.ctrlKey && e.code !== 'ControlRight' || e.metaKey || e.altKey) return;
  if (e.key === '/') { e.preventDefault(); els.search.focus(); }
  else if (e.key === 'Backspace') { e.preventDefault(); apply(engine.back()); }
  else if (/^[1-4]$/.test(e.key)) {
    const chip = engine.state.chips[Number(e.key) - 1];
    if (chip) apply(engine.goTo(chip.section.id, chip.terms));
  }
});
document.addEventListener('keyup', (e) => {
  if (e.code === 'ControlRight' && ctrlAlone) apply(engine.takeTopChip());
  ctrlAlone = false;
});

els.file.onchange = () => { addFiles([...els.file.files]); els.file.value = ''; };
els.docsBtn.onclick = (e) => { e.stopPropagation(); els.docsPanel.hidden = !els.docsPanel.hidden; };
document.addEventListener('click', (e) => { if (!els.docsPanel.contains(e.target)) els.docsPanel.hidden = true; });
let dragDepth = 0;
document.addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; document.body.classList.add('drag'); });
document.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; document.body.classList.remove('drag'); } });
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  document.body.classList.remove('drag');
  addFiles([...e.dataTransfer.files]);
});
let resizeTimer = 0;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { const s = index.get(engine.state.current); if (s) renderPage(s); }, 150);
});

// ---------------------------------------------------------------- start

(async () => {
  try {
    const saved = await store('readonly', (s) => s.getAll());
    for (const { name, data } of saved || []) {
      try { docs.set(name, await readPdf(name, data.slice(0))); } catch (err) { console.error(name, err); }
    }
  } catch (err) { console.error(err); }
  rebuild();
  window.__ready = true;
})();
initSpeech();
