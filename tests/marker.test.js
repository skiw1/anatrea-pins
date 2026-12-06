import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Box3, BoxGeometry, Group, Mesh, Object3D, Vector3 } from 'three';
import { createMarkerTemplate } from '../src/three.js';

test('imported marker fits its requested height, shares assets and keeps its tip at the origin', () => {
  const model = new Group();
  const mesh = new Mesh(new BoxGeometry(2, 4, 2));
  mesh.position.set(6, 8, 1);
  mesh.scale.y = 2;
  model.add(mesh);
  const template = createMarkerTemplate(model, .5);
  const ordinary = template.instantiate();
  const bounds = new Box3().setFromObject(ordinary);
  assert.equal(bounds.min.y, 0);
  assert.equal(bounds.max.y, .5);
  assert.equal(bounds.min.x, -bounds.max.x);
  assert.equal(ordinary.children[0].geometry, mesh.geometry);
  const overlay = template.instantiate({ overlay: true });
  assert.equal(overlay.children[0].material.depthTest, false);
  assert.equal(mesh.material.depthTest, true);
  assert.equal(template.instantiate({ overlay: true }).children[0].material, overlay.children[0].material);
  let disposed = false;
  overlay.children[0].material.addEventListener('dispose', () => { disposed = true; });
  template.dispose();
  assert.ok(disposed);
  assert.deepEqual(mesh.position.toArray(), [6, 8, 1]);
});

test('an explicit PinTip can be offset, and an empty model cannot replace a marker', () => {
  const mesh = new Mesh(new BoxGeometry(2, 4, 2));
  const tip = new Object3D();
  tip.name = 'PinTip';
  tip.position.set(1, -2, 0);
  mesh.add(tip);
  const instance = createMarkerTemplate(mesh, 1).instantiate();
  assert.ok(instance.children[0].localToWorld(new Vector3(1, -2, 0)).length() < 1e-8);
  assert.throws(() => createMarkerTemplate(new Group(), 1), /height/);
});
