function requiredText(value, field) {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError('Missing ' + field);
  return value;
}

function readAttempt(attempt) {
  if (attempt?.version !== 1 || !Array.isArray(attempt.questions) || !attempt.questions.length ||
      !Number.isSafeInteger(attempt.completedAt) || !Number.isFinite(new Date(attempt.completedAt).getTime()) ||
      !Number.isSafeInteger(attempt.durationMs) || attempt.durationMs < 0) {
    throw new TypeError('Invalid practice attempt');
  }
  requiredText(attempt.id, 'attempt ID');
  requiredText(attempt.modelId, 'model ID');
  requiredText(attempt.modelName, 'model name');
  const ids = new Set();
  for (const q of attempt.questions) {
    requiredText(q.id, 'pin ID');
    requiredText(q.label, 'pin label');
    if (ids.has(q.id) || typeof q.correct !== 'boolean' || typeof q.timedOut !== 'boolean' || (q.correct && q.timedOut)) {
      throw new TypeError('Invalid practice question');
    }
    ids.add(q.id);
  }
  return attempt;
}

// Snapshot only the fields needed for progress. Typed answers stay with exam.results().
export function createPracticeAttempt(result, {id, modelId, modelName = modelId, startedAt, completedAt = Date.now()}) {
  if (!result || !Array.isArray(result.responses) || result.total !== result.responses.length ||
      !Number.isSafeInteger(startedAt)) throw new TypeError('A completed exam and start time are required');
  return readAttempt({version: 1, id, modelId, modelName, completedAt, durationMs: completedAt - startedAt,
    questions: result.responses.map(({id, label, correct, timedOut}) => ({id, label, correct, timedOut}))});
}

function totals() {
  return {tests: 0, correct: 0, questions: 0, timedOut: 0, durationMs: 0, accuracy: null};
}
function add(t, attempt, correct, timedOut) {
  t.tests++;
  t.correct += correct;
  t.questions += attempt.questions.length;
  t.timedOut += timedOut;
  t.durationMs += attempt.durationMs;
  t.accuracy = Math.round(100 * t.correct / t.questions);
}

export function summarizePractice(attempts) {
  const overall = totals(), models = new Map(), pins = new Map(), history = [], seen = new Set();
  for (const a of Array.from(attempts, readAttempt).sort((a,b) => b.completedAt - a.completedAt)) {
    if (seen.has(a.id)) continue;
    seen.add(a.id);
    let model = models.get(a.modelId);
    if (!model) {
      model = {modelId: a.modelId, modelName: a.modelName, ...totals()};
      models.set(a.modelId, model);
    }
    let correct = 0, timedOut = 0;
    for (const q of a.questions) {
      const key = JSON.stringify([a.modelId, q.id]);
      if (!pins.has(key)) pins.set(key, {modelId: a.modelId, modelName: model.modelName, id: q.id, label: q.label, seen: 0, missed: 0});
      const pin = pins.get(key);
      pin.seen++;
      if (q.correct) correct++; else pin.missed++;
      if (q.timedOut) timedOut++;
    }
    add(overall, a, correct, timedOut);
    add(model, a, correct, timedOut);
    history.push({id: a.id, modelId: a.modelId, modelName: a.modelName, completedAt: a.completedAt,
      correct, total: a.questions.length, timedOut, durationMs: a.durationMs});
  }
  const toReview = [...pins.values()].filter(p => p.missed).sort((a,b) => b.missed - a.missed || a.label.localeCompare(b.label));
  return {overall, models: [...models.values()], history, toReview};
}
