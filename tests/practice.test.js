import test from 'node:test';
import assert from 'node:assert/strict';
import {createExam, createProject, createPracticeAttempt, summarizePractice} from '../src/index.js';

function complete(id, modelId, answers, completedAt) {
  let time = 0;
  const pins = answers.map((_, i) => ({id: String(i), label: 'Pin ' + i, answers: [], inExam: true,
    anchor: {mesh:'m', triangle:0, weights:[1,0,0], normalSign:1}}));
  const exam = createExam(createProject(modelId, {pins, exam:{count:pins.length, secondsPerPin:1}}), {now:()=>time, random:()=>0});
  assert.equal(exam.results(),null);
  for (const answer of answers) {
    const q = exam.current();
    if (answer === null) time += 1000;
    else {time += 100; exam.submit(q.id, answer);}
  }
  return createPracticeAttempt(exam.results(), {id, modelId, startedAt:completedAt-time, completedAt});
}
test('practice reports aggregate questions across sessions and scope repeated pin IDs to each model', () => {
  const a = complete('one','knee',['Pin 0',null,'wrong'],5000);
  const b = complete('two','bearing',['Pin 0'],8000);
  const report = summarizePractice(JSON.parse(JSON.stringify([a,a,b])));
  assert.deepEqual(report.overall,{tests:2, questions:4, correct:2, timedOut:1, accuracy:50, durationMs:1300});
  assert.deepEqual(report.history.map(h=>h.id),['two','one']);
  assert.deepEqual(report.models.map(m=>m.accuracy),[100,33]);
  assert.deepEqual(report.toReview.map(p=>[p.modelId,p.id,p.missed]),[['knee','1',1],['knee','2',1]]);
  assert.ok(!JSON.stringify(a).includes('wrong'));
});
test('empty history has no percentage, incomplete or malformed records cannot become results', () => {
  assert.equal(summarizePractice([]).overall.accuracy,null);
  assert.throws(()=>createPracticeAttempt(null,{}));
  const valid=complete('a','m',['Pin 0'],100);
  assert.throws(()=>summarizePractice([{...valid,questions:[{...valid.questions[0],timedOut:true}]}]));
  assert.throws(()=>summarizePractice([{...valid,version:2}]));
});
