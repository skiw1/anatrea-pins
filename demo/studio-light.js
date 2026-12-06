import * as THREE from 'three';

// Rectangular studio lights supply reflections for metal, without a panoramic image.
export function lightStudio(scene, renderer) {
  const booth = new THREE.Scene();
  booth.background = new THREE.Color(0x55585a);
  const plane = new THREE.PlaneGeometry(1, 1);
  const emitter = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 3, 3), side: THREE.DoubleSide });
  for (const [x, y, z, width, height] of [[-3, 4, 2, 4, 5], [4, 2, -2, 1.4, 5], [0, 3, -4, 4, 1]]) {
    const strip = new THREE.Mesh(plane, emitter);
    strip.position.set(x, y, z);
    strip.scale.set(width, height, 1);
    strip.lookAt(0, 0, 0);
    booth.add(strip);
  }
  const generator = new THREE.PMREMGenerator(renderer);
  const reflection = generator.fromScene(booth);
  scene.environment = reflection.texture;
  scene.environmentIntensity = .62;
  generator.dispose();
  plane.dispose();
  emitter.dispose();
  window.addEventListener('pagehide', event => { if (!event.persisted) reflection.dispose(); });
}
