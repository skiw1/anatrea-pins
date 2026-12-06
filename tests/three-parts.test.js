import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createThreeSurface } from '../src/three.js';

const pin = triangle => ({ mesh: 'root', triangle, weights: [0.21, 0.31, 0.48], normalSign: 1 });
const close = (a, b) => a.distanceTo(b) < 1e-8;

test('two pieces of one mesh move independently, and picks still use the source triangles', () => {
  const geometry = mergeGeometries([
    new BoxGeometry().translate(-1.5, 0, 0),
    new BoxGeometry().translate(1.5, 0, 0)
  ]);
  const model = new Mesh(geometry);
  model.layers.enable(2);
  const layers = model.layers.mask;
  const originalIndex = geometry.index.array.slice();
  const originalPosition = geometry.attributes.position.array.slice();
  const originalMaterials = model.material;
  const surface = createThreeSurface(model);
  const [left, right] = surface.detectedParts();
  assert.equal(surface.detectedParts().length, 2);
  assert.equal(surface.detectedParts({ split: false }).length, 1);
  assert.equal(surface.detectedPartKey(pin(8)), left.key);
  assert.equal(surface.detectedPartKey(pin(20)), right.key);
  const startLeft = surface.resolve(pin(8)).point;
  const startRight = surface.resolve(pin(20)).point;

  surface.setPartExplosion(0.65, { keys: [right.key], direction: '+y' });
  const fixed = surface.resolve(pin(8));
  const moved = surface.resolve(pin(20));
  assert.equal(model.layers.mask, 0);
  assert.equal(surface.structures()[0].visible, true);
  assert.ok(close(fixed.point, startLeft));
  assert.ok(moved.point.y > startRight.y + 0.5);
  assert.equal(moved.point.x, startRight.x);
  assert.equal(moved.mesh, model);
  assert.notEqual(moved.displayMesh, fixed.displayMesh);
  assert.equal(moved.displayMesh.layers.mask, layers);

  const camera = new PerspectiveCamera(45, 1, 0.1, 30);
  camera.position.set(0, 0, 12);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const picked = surface.pick(camera, moved.point.clone().project(camera));
  assert.equal(picked.mesh, 'root');
  assert.equal(picked.triangle, 20);
  assert.ok(close(surface.resolve(picked).point, moved.point));

  let disposals = 0;
  for (const proxy of model.children) proxy.geometry.addEventListener('dispose', () => disposals++);
  surface.setPartExplosion(0.8, { keys: [right.key], direction: '-y' });
  assert.equal(surface.resolve(pin(20)).displayMesh, moved.displayMesh);
  assert.ok(surface.resolve(pin(20)).point.y < startRight.y - 0.5);
  surface.setPartExplosion(0);
  assert.equal(disposals, 2);
  assert.equal(model.children.length, 0);
  assert.equal(model.layers.mask, layers);
  assert.equal(model.material, originalMaterials);
  assert.deepEqual(geometry.index.array, originalIndex);
  assert.deepEqual(geometry.attributes.position.array, originalPosition);
  assert.ok(close(surface.resolve(pin(8)).point, startLeft));
  assert.ok(close(surface.resolve(pin(20)).point, startRight));
  assert.equal(surface.resolve(pin(20)).displayMesh, model);
});

test('welding uses model dimensions and joins seam vertices across tolerance grid boundaries', () => {
  for (const scale of [0.0001, 10000]) {
    // The first two triangles meet at a seam with a sub-tolerance positional difference.
    const positions = [
      0, 0, 0, 1.000002, 0, 0, 0, 1, 0,
      0, 1, 0, 1.000004, 0, 0, 1, 1, 0,
      3, 0, 0, 4, 0, 0, 3, 1, 0
    ];
    const geometry = new BufferGeometry().setAttribute('position',
      new Float32BufferAttribute(positions.map(value => value * scale), 3));
    assert.deepEqual(createThreeSurface(new Mesh(geometry)).detectedParts().map(part => part.triangles), [2, 1]);
  }
});

test('radial and local-axis directions respect rotation while unchecked parts remain fixed', () => {
  const root = new Group();
  root.rotation.z = Math.PI / 3;
  const fixed = new Mesh(new BoxGeometry());
  const tilt = Math.PI / 5;
  const moving = new Mesh(new BoxGeometry(2, 0.4, 0.4).rotateZ(tilt));
  fixed.position.x = -2;
  moving.position.x = 2;
  moving.rotation.z = Math.PI / 2;
  root.add(fixed, moving);
  const surface = createThreeSurface(root);
  const [, selected] = surface.detectedParts();
  const a = { ...pin(8), mesh: '0' }, b = { ...pin(8), mesh: '1' };
  const startA = surface.resolve(a).point, startB = surface.resolve(b).point;
  surface.setPartExplosion(1, { keys: [selected.key], direction: 'radial' });
  const radial = surface.resolve(b).point.sub(startB).normalize();
  assert.ok(close(radial, new Vector3(1, 0, 0).transformDirection(root.matrixWorld)));
  assert.ok(close(surface.resolve(a).point, startA));
  surface.setPartExplosion(1, { keys: [selected.key], direction: 'part-axis' });
  const axial = surface.resolve(b).point.sub(startB).normalize();
  const expectedAxis = new Vector3(Math.cos(tilt), Math.sin(tilt), 0).transformDirection(moving.matrixWorld);
  assert.ok(Math.abs(axial.dot(expectedAxis)) > 0.9999);
  assert.ok(close(surface.resolve(a).point, startA));
});
