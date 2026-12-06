import { Box3, Group, Mesh, Vector3 } from 'three';

// The caller owns the source geometry, textures and materials. Instances share them.
export function createMarkerTemplate(model, height) {
  if (!Number.isFinite(height) || height <= 0) throw new RangeError('Expected a positive marker height.');
  model.updateWorldMatrix(true, true);
  const parts = new Group();
  model.traverseVisible(node => {
    if (node.isSkinnedMesh || node.isInstancedMesh || node.geometry?.morphAttributes?.position?.length) {
      throw new TypeError('Use a static mesh for a marker.');
    }
    if (!node.isMesh || !node.geometry.attributes.position?.count) return;
    const part = new Mesh(node.geometry, node.material);
    part.matrixAutoUpdate = false;
    part.matrix.copy(node.matrixWorld);
    parts.add(part);
  });
  const bounds = new Box3().setFromObject(parts, true);
  const span = bounds.max.y - bounds.min.y;
  if (!(span > 0 && Number.isFinite(span)) || ![...bounds.min, ...bounds.max].every(Number.isFinite)) {
    throw new RangeError('The marker needs visible geometry with height along +Y.');
  }
  const tip = bounds.getCenter(new Vector3());
  tip.y = bounds.min.y;
  model.getObjectByName('PinTip')?.getWorldPosition(tip);
  parts.scale.setScalar(height / span);
  parts.position.copy(tip).multiplyScalar(-height / span);
  const overlayMaterials = new Map();
  function foreground(material) {
    if (!overlayMaterials.has(material)) {
      const copy = material.clone();
      copy.depthTest = copy.depthWrite = false;
      overlayMaterials.set(material, copy);
    }
    return overlayMaterials.get(material);
  }
  return {
    instantiate({ overlay = false } = {}) {
      const instance = parts.clone();
      if (overlay) for (const part of instance.children) {
        part.material = Array.isArray(part.material) ? part.material.map(foreground) : foreground(part.material);
        part.renderOrder = 1;
      }
      return instance;
    },
    dispose() {
      for (const material of overlayMaterials.values()) material.dispose();
      overlayMaterials.clear();
    }
  };
}
