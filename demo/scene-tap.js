import { MOUSE, TOUCH } from 'three';

export function configureNavigation(controls, { placing, painting }) {
  controls.enableRotate = !placing;
  controls.enablePan = !placing && !painting;
  controls.enableDamping = !painting;
  controls.zoomToCursor = false;
  controls.mouseButtons.LEFT = painting ? null : MOUSE.ROTATE;
  controls.mouseButtons.RIGHT = painting ? MOUSE.ROTATE : MOUSE.PAN;
  controls.touches.ONE = placing || painting ? null : TOUCH.ROTATE;
  controls.touches.TWO = painting ? TOUCH.DOLLY_ROTATE : TOUCH.DOLLY_PAN;
}

export function createSceneTap() {
  let start;
  const withinTap = event => Math.hypot(event.clientX - start.x, event.clientY - start.y) <= 6;
  return {
    down(event) {
      start = event.isPrimary && event.button === 0
        ? { id: event.pointerId, x: event.clientX, y: event.clientY }
        : null;
    },
    move(event) {
      if (start?.id === event.pointerId && !withinTap(event)) start = null;
    },
    up(event) {
      if (start?.id !== event.pointerId) return false;
      const tap = event.button === 0 && withinTap(event);
      start = null;
      return tap;
    },
    cancel(event) {
      if (start?.id === event.pointerId) start = null;
    }
  };
}
