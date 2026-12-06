import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MOUSE, TOUCH } from 'three';
import { configureNavigation, createSceneTap } from '../demo/scene-tap.js';

const pointer = overrides => ({ pointerId: 1, isPrimary: true, button: 0, clientX: 20, clientY: 30, ...overrides });

test('painting reserves primary drag and still allows orbit and zoom, then restores navigation', () => {
  const controls = { mouseButtons: {}, touches: {}, enableZoom: true };
  configureNavigation(controls, { painting: true, placing: false });
  assert.equal(controls.enableRotate, true);
  assert.equal(controls.enableZoom, true);
  assert.equal(controls.mouseButtons.LEFT, null);
  assert.equal(controls.mouseButtons.RIGHT, MOUSE.ROTATE);
  assert.equal(controls.touches.ONE, null);
  assert.equal(controls.touches.TWO, TOUCH.DOLLY_ROTATE);
  configureNavigation(controls, { painting: false, placing: true });
  assert.equal(controls.enableRotate, false);
  configureNavigation(controls, { painting: false, placing: false });
  assert.equal(controls.enableRotate && controls.enablePan, true);
  assert.equal(controls.mouseButtons.LEFT, MOUSE.ROTATE);
  assert.equal(controls.mouseButtons.RIGHT, MOUSE.PAN);
  assert.equal(controls.touches.ONE, TOUCH.ROTATE);
  assert.equal(controls.touches.TWO, TOUCH.DOLLY_PAN);
});

test('a click or light touch selects once, but a right click does not', () => {
  const gesture = createSceneTap();
  gesture.down(pointer({ pointerType: 'mouse' }));
  assert.equal(gesture.up(pointer()), true);
  assert.equal(gesture.up(pointer()), false);
  gesture.down(pointer({ pointerType: 'touch' }));
  gesture.move(pointer({ clientX: 23 }));
  assert.equal(gesture.up(pointer({ clientX: 23 })), true);
  gesture.down(pointer({ button: 2 }));
  assert.equal(gesture.up(pointer({ button: 2 })), false);
});

test('rotation, multi-touch and cancellation never select a model part', () => {
  const gesture = createSceneTap();
  gesture.down(pointer());
  gesture.move(pointer({ clientX: 55 }));
  assert.equal(gesture.up(pointer()), false);

  gesture.down(pointer());
  gesture.down(pointer({ pointerId: 2, isPrimary: false }));
  assert.equal(gesture.up(pointer()), false);
  assert.equal(gesture.up(pointer({ pointerId: 2, isPrimary: false })), false);

  gesture.down(pointer());
  gesture.cancel(pointer());
  assert.equal(gesture.up(pointer()), false);
});
