import { createPracticeAttempt, summarizePractice } from '../src/index.js';

const prefix = 'anatrea-pins.practice.v1.';
const attempts = new Map();
let storageWarning = false;
function readStorage() {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(prefix)) continue;
      try {
        const a = JSON.parse(localStorage.getItem(key));
        if (key !== prefix + a.id || attempts.has(a.id)) continue;
        summarizePractice([a]);
        attempts.set(a.id, a);
      } catch { storageWarning = true; }
    }
  } catch { storageWarning = true; }
}
function node(tag, value) {
  const el = document.createElement(tag);
  el.textContent = value;
  return el;
}
export function attachPracticePanel(panel) {
  readStorage();
  function render() {
    const sk = document.documentElement.lang === 'sk';
    const t = (en, slovak) => sk ? slovak : en;
    const {overall, models, history, toReview} = summarizePractice(attempts.values());
    const date = new Intl.DateTimeFormat(sk ? 'sk' : 'en', {dateStyle:'short', timeStyle:'short'});
    const nodes = [node('h3', t('Practice history', 'História testov'))];
    if (!overall.tests) {
      nodes.push(node('p', t('Complete a test to see your progress here.', 'Po dokončení prvého testu tu uvidíš svoj pokrok.')));
    } else {
      const metrics = node('dl', '');
      for (const [label,value] of [
        [t('Completed tests','Dokončené testy'),overall.tests],
        [t('Accuracy','Úspešnosť'),overall.accuracy + ' %'],
        [t('Correct answers','Správne odpovede'),overall.correct + ' / ' + overall.questions],
        [t('Time in completed tests','Čas v dokončených testoch'),Math.floor(overall.durationMs / 60000) + ' min ' + Math.floor(overall.durationMs / 1000 % 60) + ' s'],
        [t('Timed out','Vypršal čas'),overall.timedOut]
      ]) metrics.append(node('dt', label),node('dd',value));
      nodes.push(metrics);
      function list(title, lines) {
        const items = node('ul','');
        for (const line of lines) items.append(node('li',line));
        nodes.push(node('h4',title),items);
      }
      list(t('By model','Podľa modelu'), models.map(m => m.modelName + ' · ' + m.correct + '/' + m.questions + ' · ' + m.accuracy + ' %'));
      list(t('Recent tests','Posledné testy'), history.slice(0,5).map(a => date.format(a.completedAt) + ' · ' + a.modelName + ' · ' + a.correct + '/' + a.total));
      if (toReview.length) list(t('Pins to review','Piny na zopakovanie'), toReview.slice(0,5).map(p => p.label + ' · ' + p.modelName + ' · ' + t('missed','chyby') + ' ' + p.missed + '/' + p.seen));
    }
    nodes.push(node('small', storageWarning ? t('Some history could not be read or saved in this browser.', 'Časť histórie sa v tomto prehliadači nepodarilo načítať alebo uložiť.') : t('Saved in this browser on this device.', 'Uložené v tomto prehliadači na tomto zariadení.')));
    panel.replaceChildren(...nodes);
  }
  window.addEventListener('storage', e => {
    if (e.key?.startsWith(prefix) || e.key === null) {
      if (!e.newValue && e.key) attempts.delete(e.key.slice(prefix.length));
      if (!e.key) attempts.clear();
      readStorage(); render();
    }
  });
  render();
  return {render, save(result, info) {
    const a = createPracticeAttempt(result, info);
    if (attempts.has(a.id)) return;
    attempts.set(a.id, a);
    try { localStorage.setItem(prefix + a.id, JSON.stringify(a)); } catch { storageWarning = true; }
    render();
  }};
}
