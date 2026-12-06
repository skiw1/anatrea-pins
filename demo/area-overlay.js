import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, LinearSRGBColorSpace, Mesh, ShaderMaterial } from 'three';

export const defaultAreaColor = '#aa303c';

// Barycentric distances give a pixel-width outline only along exposed edges.
// Interior edges use a constant coordinate so welded UV seams stay invisible.
export function createAreaOverlay(scene) {
  const items = new Map();
  const template = new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide, forceSinglePass: true,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    uniforms: { selected: { value: 0 }, glow: { value: 0 }, tint: { value: new Color() } },
    vertexShader: `attribute vec3 edgeDistance;
      varying vec3 edges;
      void main() {
        edges = edgeDistance;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `uniform float selected, glow;
      uniform vec3 tint;
      varying vec3 edges;
      void main() {
        vec3 pixels = edges / max(fwidth(edges), vec3(0.000001));
        float d = min(pixels.x, min(pixels.y, pixels.z));
        float border = 1. - smoothstep(0.5, 1.6, d);
        float light = max(border, glow * 0.6 * exp(-d / 4.));
        vec3 fill = mix(tint, vec3(1.), .12*selected);
        gl_FragColor = vec4(mix(fill, mix(tint, vec3(1.), .68), light), .43 + .12*selected + .32*light);
      }`
  });
  function clearPatches(group) {
    for (const obj of group.children) obj.geometry.dispose();
    group.clear();
  }
  function drop(entry) {
    scene.remove(entry.group);
    clearPatches(entry.group);
    entry.material.dispose();
  }
  return {
    clear() { for (const entry of items.values()) drop(entry); items.clear(); },
    sync(surface, pins, activeId, glow, throughSurface = false) {
      const used = new Set();
      for (const pin of pins) {
        used.add(pin.id);
        let entry = items.get(pin.id);
        if (!entry) {
          entry = { group: new Group(), material: template.clone(), ranges: null };
          items.set(pin.id, entry);
          scene.add(entry.group);
        }
        if (entry.ranges !== pin.area.triangleRanges) {
          const { group, material } = entry;
          clearPatches(group);
          for (const patch of surface.areaTools(pin.anchor.mesh).patches(pin.area.triangleRanges)) {
            const source = patch.display.geometry.attributes.position;
            const positions = [], edges = [];
            patch.indices.forEach((index, i) => {
              positions.push(source.getX(index), source.getY(index), source.getZ(index));
              const mask = patch.boundaryMasks[Math.floor(i / 3)];
              for (let side = 0; side < 3; side++) {
                edges.push(mask & (1 << side) ? Number(i % 3 === (side + 2) % 3) : 1);
              }
            });
            const geometry = new BufferGeometry();
            geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
            geometry.setAttribute('edgeDistance', new Float32BufferAttribute(edges, 3));
            const obj = new Mesh(geometry, material);
            obj.matrixAutoUpdate = false;
            patch.display.updateWorldMatrix(true, false);
            obj.matrix.copy(patch.display.matrixWorld);
            group.add(obj);
          }
          entry.ranges = pin.area.triangleRanges;
        }
        const selected = pin.id === activeId;
        const { material } = entry;
        // The overlay shader writes display RGB directly.
        material.uniforms.tint.value.setStyle(pin.area.color ?? defaultAreaColor, LinearSRGBColorSpace);
        material.uniforms.selected.value = Number(selected);
        material.uniforms.glow.value = Number(glow);
        material.depthTest = !throughSurface;
        for (const obj of entry.group.children) obj.renderOrder = selected ? 2 : 1;
      }
      for (const [id, entry] of items) if (!used.has(id)) { drop(entry); items.delete(id); }
    }
  };
}
