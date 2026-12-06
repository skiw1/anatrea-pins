import { normalizeRanges, editAreaRanges } from './area-ranges.js';
export { editAreaRanges };
export { createPracticeAttempt, summarizePractice } from './practice.js';

export function findAreaPin(pins, anchor) {
  return anchor && pins.findLast(pin => pin.area && pin.anchor.mesh === anchor.mesh &&
    pin.area.triangleRanges.some(([lo, hi]) => anchor.triangle >= lo && anchor.triangle <= hi)) || null;
}

function nonemptyText(value, field) {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(`${field} must be non-empty text.`);
  return value.trim();
}

function integer(value, minimum, maximum, field) {
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    throw new RangeError(`${field} must be an integer from ${minimum} to ${maximum}.`);
  }
  return value;
}

function validateAnchor(anchor) {
  if (!anchor || !Array.isArray(anchor.weights) || anchor.weights.length !== 3 ||
      !anchor.weights.every(weight => Number.isFinite(weight) && weight >= 0 && weight <= 1) ||
      Math.abs(anchor.weights.reduce((sum, weight) => sum + weight, 0) - 1) > 1e-6 ||
      ![-1, 1].includes(anchor.normalSign)) {
    throw new TypeError('Invalid surface anchor.');
  }
  return {
    mesh: nonemptyText(anchor.mesh, 'Mesh key'),
    triangle: integer(anchor.triangle, 0, Number.MAX_SAFE_INTEGER, 'Triangle'),
    weights: [...anchor.weights],
    normalSign: anchor.normalSign
  };
}

export function normalizeAnswer(value) {
  return String(value ?? '').normalize('NFC').toLowerCase().trim().replace(/\s+/gu, ' ');
}

function validatePin(pin) {
  if (!pin || typeof pin.inExam !== 'boolean' || !Array.isArray(pin.answers)) {
    throw new TypeError('A pin needs an answer list and an inExam flag.');
  }
  const validated = {
    id: nonemptyText(pin.id, 'Pin ID'),
    label: nonemptyText(pin.label, 'Pin label'),
    answers: [...new Set(pin.answers.map(answer => nonemptyText(answer, 'Accepted answer')))],
    inExam: pin.inExam,
    anchor: validateAnchor(pin.anchor)
  };
  if (pin.area !== undefined) {
    const triangleRanges = normalizeRanges(pin.area?.triangleRanges);
    const face = validated.anchor.triangle;
    if (!triangleRanges.some(([lo, hi]) => lo <= face && face <= hi)) {
      throw new RangeError('An area pin must lie on a painted triangle.');
    }
    validated.area = { triangleRanges };
    if (pin.area.color !== undefined) {
      if (typeof pin.area.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(pin.area.color)) {
        throw new TypeError('Area color must be a six-digit hex color.');
      }
      validated.area.color = pin.area.color.toLowerCase();
    }
  }
  return validated;
}

const projectVersion = pins => pins.some(pin => pin.area) ? 2 : 1;

export function createProject(modelId, { pins = [], exam = { count: 20, secondsPerPin: 30 } } = {}) {
  const validatedPins = Array.from(pins, validatePin);
  if (new Set(validatedPins.map(pin => pin.id)).size !== validatedPins.length) {
    throw new TypeError('Pin IDs must be unique.');
  }
  return {
    version: projectVersion(validatedPins),
    modelId: nonemptyText(modelId, 'Model ID'),
    pins: validatedPins,
    exam: {
      count: integer(exam.count, 1, 1000, 'Pin count'),
      secondsPerPin: integer(exam.secondsPerPin, 1, 3600, 'Seconds per pin')
    }
  };
}

export function parseProject(json) {
  const data = JSON.parse(json);
  if (![1, 2].includes(data?.version) || !Array.isArray(data.pins) || !data.exam ||
      (data.version === 1 && data.pins.some(pin => pin?.area !== undefined))) {
    throw new TypeError('Unsupported pin project format.');
  }
  return createProject(data.modelId, data);
}

export function serializeProject(project) {
  return `${JSON.stringify(createProject(project.modelId, project), null, 2)}\n`;
}

export function upsertPin(project, pin) {
  const updated = validatePin(pin);
  const pins = project.pins.slice();
  const index = pins.findIndex(entry => entry.id === updated.id);
  if (index === -1) pins.push(updated);
  else pins[index] = updated;
  return { ...project, version: projectVersion(pins), pins };
}

export function removePin(project, id) {
  const pins = project.pins.filter(pin => pin.id !== id);
  return { ...project, version: projectVersion(pins), pins };
}

export function createExam(project, { now = () => performance.now(), random = Math.random } = {}) {
  const { pins, exam } = createProject(project.modelId, project);
  const questions = pins.filter(pin => pin.inExam);
  if (questions.length < exam.count) {
    throw new RangeError(`Enable at least ${exam.count} pins to start this exam.`);
  }
  for (let index = 0; index < exam.count; index += 1) {
    const swap = index + Math.floor(random() * (questions.length - index));
    [questions[index], questions[swap]] = [questions[swap], questions[index]];
  }
  const duration = exam.secondsPerPin * 1000;
  const responses = [];
  let deadline = now() + duration;

  function record(answer, timedOut) {
    const pin = questions[responses.length];
    const normalized = normalizeAnswer(answer);
    responses.push({
      id: pin.id,
      label: pin.label,
      answer,
      correct: !timedOut && [pin.label, ...pin.answers].some(value => normalizeAnswer(value) === normalized),
      timedOut
    });
  }

  function expire(time) {
    while (responses.length < exam.count && time >= deadline) {
      record('', true);
      deadline += duration;
    }
  }

  return {
    current() {
      const time = now();
      expire(time);
      if (responses.length === exam.count) return null;
      const { id, anchor } = questions[responses.length];
      return {
        id,
        anchor: { ...anchor, weights: [...anchor.weights] },
        number: responses.length + 1,
        total: exam.count,
        remainingMs: deadline - time
      };
    },
    submit(id, answer) {
      const time = now();
      expire(time);
      if (responses.length === exam.count || questions[responses.length].id !== id) return false;
      record(String(answer ?? '').trim(), false);
      deadline = time + duration;
      return true;
    },
    lastResponse() {
      const response = responses.at(-1);
      if (!response) return null;
      return { number: responses.length, correct: response.correct, timedOut: response.timedOut };
    },
    results() {
      expire(now());
      if (responses.length < exam.count) return null;
      return {
        score: responses.filter(response => response.correct).length,
        total: exam.count,
        responses: responses.map(response => ({ ...response }))
      };
    }
  };
}
