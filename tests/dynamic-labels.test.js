import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, Group, Mesh, OrthographicCamera, PerspectiveCamera, Vector2 } from 'three';
import { createThreeSurface } from '../src/three.js';
import { layoutLabels } from '../demo/dynamic-labels.js';

test('labels stay on their projected surface and fade behind the same or another mesh', () => {
  for (const camera of [new PerspectiveCamera(45, 1, .1, 25), new OrthographicCamera(-2, 2, 2, -2, .1, 25)]) {
    const root = new Group();
    const target = new Mesh(new BoxGeometry()), cover = new Mesh(new BoxGeometry());
    cover.position.set(1.5, 0, 1.5);
    root.add(target, cover);
    const surface = createThreeSurface(root);
    camera.position.z = 5;
    const anchor = surface.pick(camera, new Vector2(.03, 0));
    const project = () => surface.projectAnchors(camera, [anchor])[0];
    assert.ok(Math.abs(project().x - .03) < 1e-6);
    assert.equal(project().occluded, false);
    cover.position.x = 0;
    assert.equal(project().occluded, true);
    surface.setVisibleStructures([anchor.mesh]);
    assert.equal(project().occluded, false);
    camera.position.z = -5;
    camera.lookAt(0, 0, 0);
    assert.equal(project().occluded, true);
    assert.ok(project().x < 0);
    camera.position.z = 5;
    assert.equal(project(), null);
    camera.lookAt(0, 0, 0);
    surface.setVisibleStructures([]);
    assert.equal(project(), null);
  }
});

test('labels track the exploded display mesh and return to the original screen position', () => {
  const root = new Group(), target = new Mesh(new BoxGeometry()), other = new Mesh(new BoxGeometry());
  other.position.x = 1.5;
  root.add(target, other);
  const surface = createThreeSurface(root), camera = new PerspectiveCamera(55, 1, .1, 100);
  camera.position.z = 8;
  const anchor = surface.pick(camera, new Vector2());
  const project = () => surface.projectAnchors(camera, [anchor])[0];
  const before = project(), key = surface.detectedPartKey(anchor);
  surface.setPartExplosion(.5, { keys: [key], direction: '+y' });
  assert.ok(project().y > before.y);
  surface.setPartExplosion(0);
  assert.deepEqual(project(), before);
});

test('a crowded label column keeps the active question, separates rows and respects the viewport', () => {
  const points = [0, 1, 2, 3].map(i => ({ index: i, y: 80 + i, active: i === 3, occluded: i === 1 }));
  const rows = layoutLabels(points, 84);
  assert.deepEqual(rows.map(row => row.index), [0, 2, 3]);
  assert.deepEqual(rows.map(row => row.labelY), [14, 42, 70]);
  assert.deepEqual(layoutLabels(points, 0), []);
});
