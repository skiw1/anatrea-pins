import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, LinearSRGBColorSpace, Mesh, Scene, Vector3 } from 'three';
import { createAreaOverlay, defaultAreaColor } from '../demo/area-overlay.js';
import { createThreeSurface } from '../src/three.js';
import { createExam, createProject, editAreaRanges, findAreaPin, parseProject, removePin, serializeProject, upsertPin } from '../src/index.js';

const hit = (triangle = 0) => ({ mesh: 'root', triangle, weights: [1 / 3, 1 / 3, 1 / 3], normalSign: 1 });

test('the quiz returns an anchor and keeps answer labels out of the question, including on timeout', () => {
  const pin = { id: 'a', label: 'Painted surface', answers: ['alias'], anchor: hit(),
    inExam: true, area: { triangleRanges: [[0, 2]] } };
  const project = createProject('model', { pins: [pin, { ...pin, id: 'b', inExam: false }],
    exam: { count: 1, secondsPerPin: 1 } });
  for (const timeout of [false, true]) {
    let time = 0;
    const exam = createExam(project, { now: () => time });
    assert.deepEqual(exam.current(), { id: 'a', anchor: hit(), number: 1, total: 1, remainingMs: 1000 });
    assert.equal(exam.results(), null);
    if (timeout) time = 1001;
    else assert.ok(exam.submit('a', 'alias'));
    assert.equal(exam.current(), null);
    const [response] = exam.results().responses;
    assert.equal(response.id, pin.id);
    assert.equal(response.label, pin.label);
    assert.equal(response.correct, !timeout);
    assert.equal(response.timedOut, timeout);
  }
});

test('picking an area uses both mesh and original triangle, including overlapping annotations', () => {
  const first = { anchor: hit(), area: { triangleRanges: [[0, 2], [5, 5]] } };
  const second = { ...first, anchor: hit(1), area: { triangleRanges: [[1, 1]] } };
  const pins = [first, second, { anchor: hit() }];
  assert.equal(findAreaPin(pins, hit(1)), second);
  assert.equal(findAreaPin(pins, hit(5)), first);
  assert.equal(findAreaPin(pins, hit(3)), null);
  assert.equal(findAreaPin(pins, { ...hit(), mesh: 'other' }), null);
});

test('display patches follow each separated piece and omit internal seam edges from the outline', () => {
  const surface = fromFaces([
    [[0, 0, 0], [1, 0, 0], [0, 1, 0]],
    [[1, 0, 0], [1, 1, 0], [0, 1, 0]],
    [[3, 0, 0], [4, 0, 0], [3, 1, 0]]
  ]);
  const tools = surface.areaTools('root');
  const initial = tools.patches([[0, 2]]);
  assert.deepEqual(initial[0].boundaryMasks, [5, 3, 7]);
  surface.setPartExplosion(1, { direction: '+y' });
  const patches = tools.patches([[0, 2]]);
  assert.equal(patches.length, 2);
  assert.equal(patches[0].display, surface.resolve(hit(1)).displayMesh);
  assert.equal(patches[1].display, surface.resolve(hit(2)).displayMesh);
  assert.deepEqual(patches[1].indices, [6, 7, 8]);
  surface.setPartExplosion(0);
  assert.equal(tools.patches([[0, 2]])[0].display, initial[0].display);
});
function fromFaces(faces) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(faces.flat(2), 3));
  return createThreeSurface(new Mesh(geometry));
}

test('a brush spans the near face of a thin closed wall but does not jump through it', () => {
  const surface = createThreeSurface(new Mesh(new BoxGeometry(2, 2, 0.01)));
  const tools = surface.areaTools('root');
  const front = { ...hit(8), weights: [0.02, 0.49, 0.49] };
  assert.deepEqual(tools.brush(front, 0.2), [[8, 9]]);
  assert.deepEqual(tools.brush(front, 0), [[8, 8]]);
  assert.deepEqual(tools.brush(front, 20), [[0, 11]]);
  assert.throws(() => tools.brush({ ...front, mesh: 'other' }, 1), /mesh/);
});

test('welded seams allow smooth selection, but a crease or a shared vertex stops it', () => {
  const surface = fromFaces([
    [[0, 0, 0], [1, 0, 0], [0, 1, 0]],
    [[1.0000002, 0, 0], [0, 1, 0], [1, 1, 0]], // reversed winding
    [[1, 0, 0], [1, 1, 0], [1, 1, 1]],
    [[1, 1, 0], [3, 1, 1], [3, 2, 1]]
  ]);
  const tools = surface.areaTools('root');
  assert.deepEqual(tools.smooth(hit(), 10), [[0, 1]]);
  assert.deepEqual(tools.smooth(hit(), 91), [[0, 2]]);
  assert.deepEqual(tools.brush(hit(), 100), [[0, 2]]);
  assert.equal(tools.anchor([[1, 1]], hit()).normalSign, -1);
});

test('brush radius is measured after non-uniform scaling', () => {
  const mesh = new Mesh(new BoxGeometry());
  const tools = createThreeSurface(mesh).areaTools('root');
  const front = { ...hit(8), weights: [0.5, 0.25, 0.25] };
  const before = tools.brush(front, 0.38);
  mesh.scale.set(10, 10, 1);
  assert.notDeepEqual(before, tools.brush(front, 0.38));
  assert.deepEqual(tools.brush(front, 0.38), [[8, 8]]);
});

test('the area-weighted center projects onto a painted triangle even across a gap', () => {
  const surface = fromFaces([
    [[0, 0, 0], [2, 0, 0], [0, 2, 0]],
    [[4, 0, 0], [5, 0, 0], [4, 1, 0]],
    [[2, 0, 0], [3, 0, 0], [2, 1, 0]]
  ]);
  const tools = surface.areaTools('root');
  const anchor = tools.anchor([[0, 1]], hit());
  // Areas 2 and 0.5 give centroid (1.4, 0.6), on the first triangle.
  assert.ok(surface.resolve(anchor).point.distanceTo(new Vector3(1.4, 0.6, 0)) < 1e-10);
  const outside = fromFaces([
    [[0, 0, 0], [1, 0, 0], [0, 1, 0]],
    [[2, 0, 0], [3, 0, 0], [2, 1, 0]],
    [[4, 0, 0], [5, 0, 0], [4, 1, 0]]
  ]);
  const projected = outside.areaTools('root').anchor([[0, 0], [2, 2]], hit());
  assert.equal(projected.triangle, 0);
  assert.ok(outside.resolve(projected).point.distanceTo(new Vector3(1, 0, 0)) < 1e-10);
  assert.throws(() => tools.anchor([[0, 100]], hit()), /triangles/);
});

test('paint and erase merge or split inclusive ranges without changing earlier strokes', () => {
  const before = [[1, 5], [9, 12]];
  assert.deepEqual(editAreaRanges(before, [[6, 8]]), [[1, 12]]);
  assert.deepEqual(editAreaRanges(before, [[3, 10]], { erase: true }), [[1, 2], [11, 12]]);
  assert.deepEqual(editAreaRanges(before, [[0, 20]], { erase: true }), []);
  assert.deepEqual(before, [[1, 5], [9, 12]]);
});

test('legacy files retain exact anchors and v2 area projects round-trip with a single pin', () => {
  const pin = { id: 'p', label: 'Pin', answers: [], inExam: false, anchor: hit() };
  const legacy = { version: 1, modelId: 'm', pins: [pin], exam: { count: 1, secondsPerPin: 30 } };
  assert.deepEqual(parseProject(JSON.stringify(legacy)), legacy);
  const area = { ...pin, id: 'a', answers: ['front'], inExam: true, area: { triangleRanges: [[0, 3]] } };
  const mixed = upsertPin(legacy, area);
  assert.deepEqual(mixed, { ...legacy, version: 2, pins: [pin, area] });
  assert.deepEqual(parseProject(serializeProject(mixed)), mixed);
  assert.deepEqual(removePin(mixed, 'a'), legacy);
  assert.throws(() => parseProject(JSON.stringify({ ...mixed, version: 1 })), /format/);
  for (const ranges of [[], [[1, 3]], [[3, 1]], [[-1, 5]]]) {
    assert.throws(() => createProject('m', { pins: [{ ...area, area: { triangleRanges: ranges } }] }));
  }
});

test('optional area colors round-trip independently of ordinary pins and older areas', () => {
  const pin = { id: 'plain', label: 'Pin', answers: [], inExam: true, anchor: hit() };
  const area = { ...pin, id: 'pink', area: { triangleRanges: [[0, 0]] } };
  const colorPin = { ...area, id: 'blue', area: { ...area.area, color: '#49ACFF' } };
  const project = createProject('m', { pins: [pin, area, colorPin] });
  const saved = parseProject(serializeProject(project));
  assert.equal(saved.version, 2);
  assert.deepEqual(saved.pins.slice(0, 2), [pin, area]);
  assert.equal(saved.pins[2].area.color, '#49acff');
  for (const color of ['blue', '#12', 12, null]) {
    assert.throws(() => upsertPin(saved, { ...area, area: { ...area.area, color } }), /color/);
  }
});

test('overlay colors are independent, update in place, and clear for a plain question', () => {
  const scene = new Scene();
  const overlay = createAreaOverlay(scene);
  const surface = createThreeSurface(new Mesh(new BoxGeometry()));
  const a = { id: 'a', anchor: hit(), area: { triangleRanges: [[0, 0]] } };
  const b = { id: 'b', anchor: hit(1), area: { triangleRanges: [[1, 1]], color: '#14b489' } };
  const colors = () => scene.children.map(group =>
    '#' + group.children[0].material.uniforms.tint.value.getHexString(LinearSRGBColorSpace));
  overlay.sync(surface, [a, b], a.id, false);
  assert.deepEqual(colors(), [defaultAreaColor, '#14b489']);
  const geometry = scene.children[0].children[0].geometry;
  overlay.sync(surface, [{ ...a, area: { ...a.area, color: '#7732ca' } }], a.id, false);
  assert.equal(scene.children[0].children[0].geometry, geometry);
  assert.deepEqual(colors(), ['#7732ca']);
  overlay.sync(surface, [], null, false);
  assert.deepEqual(colors(), []);
});
