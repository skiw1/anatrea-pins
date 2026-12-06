import { Box3, BufferGeometry, Matrix4, Mesh, Sphere, Vector3 } from 'three';
import { weldedVertexIds } from './surface-winding.js';

const axes = ['x', 'y', 'z'];
const longestAxis = size => axes.reduce((longest, axis) => size[axis] > size[longest] ? axis : longest);
const triangleVertex = (geometry, offset) => geometry.index ? geometry.index.getX(offset) : offset;

function connectedFaces(geometry, count) {
  const welded = weldedVertexIds(geometry.attributes.position);
  const parent = Int32Array.from({ length: count }, (_, i) => i);
  const firstFace = new Map();
  function find(face) {
    while (parent[face] !== face) {
      parent[face] = parent[parent[face]];
      face = parent[face];
    }
    return face;
  }
  for (let face = 0; face < count; face++) {
    for (let corner = 0; corner < 3; corner++) {
      const vertex = welded[triangleVertex(geometry, face * 3 + corner)];
      if (firstFace.has(vertex)) parent[find(face)] = find(firstFace.get(vertex));
      else firstFace.set(vertex, face);
    }
  }
  const groups = new Map();
  for (let face = 0; face < count; face++) {
    const group = find(face);
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(face);
  }
  return [...groups.values()];
}

function pieceData(meshKey, mesh, faces, component) {
  const bounds = new Box3(), point = new Vector3();
  for (const face of faces) {
    for (let corner = 0; corner < 3; corner++) {
      bounds.expandByPoint(point.fromBufferAttribute(mesh.geometry.attributes.position,
        triangleVertex(mesh.geometry, face * 3 + corner)));
    }
  }
  return { key: JSON.stringify([meshKey, component]), meshKey, mesh, faces, bounds };
}

function makeProxy(piece) {
  const { mesh, faces } = piece;
  const source = mesh.geometry, geometry = new BufferGeometry();
  for (const [name, attribute] of Object.entries(source.attributes)) geometry.setAttribute(name, attribute);
  geometry.setIndex(faces.flatMap(face => [0, 1, 2].map(corner => triangleVertex(source, face * 3 + corner))));
  const start = faces.findIndex(face => face * 3 >= source.drawRange.start);
  const stop = faces.findIndex(face => face * 3 >= source.drawRange.start + source.drawRange.count);
  geometry.setDrawRange(Math.max(0, start) * 3, start < 0 ? 0 : ((stop < 0 ? faces.length : stop) - start) * 3);
  for (const group of source.groups) {
    const first = faces.findIndex(face => face * 3 >= group.start);
    if (first < 0) continue;
    const last = faces.findIndex(face => face * 3 >= group.start + group.count);
    geometry.addGroup(first * 3, ((last < 0 ? faces.length : last) - first) * 3, group.materialIndex);
  }
  geometry.boundingBox = piece.bounds.clone();
  geometry.boundingSphere = piece.bounds.getBoundingSphere(new Sphere());
  const proxy = new Mesh(geometry, mesh.material);
  proxy.name = mesh.name;
  proxy.renderOrder = mesh.renderOrder;
  proxy.frustumCulled = mesh.frustumCulled;
  proxy.castShadow = mesh.castShadow;
  proxy.receiveShadow = mesh.receiveShadow;
  return proxy;
}

const allowedDirections = ['auto', '+x', '-x', '+y', '-y', '+z', '-z', 'radial', 'part-axis'];

function partAxis(piece) {
  if (piece.axis) return piece.axis;
  const { faces, mesh } = piece;
  const geometry = mesh.geometry;
  const origin = piece.bounds.getCenter(new Vector3());
  const point = new Vector3(), sum = new Vector3(), squares = new Vector3(), cross = new Vector3();
  const vertices = new Set();
  for (const face of faces) for (let corner = 0; corner < 3; corner++) {
    vertices.add(triangleVertex(geometry, face * 3 + corner));
  }
  for (const vertex of vertices) {
    point.fromBufferAttribute(geometry.attributes.position, vertex).sub(origin);
    const { x, y, z } = point;
    sum.add(point);
    squares.x += x * x;
    squares.y += y * y;
    squares.z += z * z;
    cross.x += x * y;
    cross.y += y * z;
    cross.z += z * x;
  }
  const { x, y, z } = sum;
  const inverse = 1 / vertices.size;
  const xx = squares.x - x * x * inverse, yy = squares.y - y * y * inverse, zz = squares.z - z * z * inverse;
  const xy = cross.x - x * y * inverse, yz = cross.y - y * z * inverse, zx = cross.z - z * x * inverse;
  const direction = new Vector3();
  direction[longestAxis(new Vector3(xx, yy, zz))] = 1;
  for (let i = 0; i < 16; i++) {
    const { x, y, z } = direction;
    point.set(xx * x + xy * y + zx * z, xy * x + yy * y + yz * z, zx * x + yz * y + zz * z);
    if (!point.lengthSq()) break;
    direction.copy(point).normalize();
  }
  piece.axis = direction;
  return direction;
}

function layout(root, pieces, selection, direction, defaultAxis) {
  root.updateWorldMatrix(true, true);
  const worldToRoot = new Matrix4().copy(root.matrixWorld).invert();
  const bounds = new Box3();
  const entries = pieces.map(piece => {
    const localToRoot = new Matrix4().multiplyMatrices(worldToRoot, piece.mesh.matrixWorld);
    const box = piece.bounds.clone().applyMatrix4(localToRoot);
    bounds.union(box);
    return { piece, localToRoot, box, center: box.getCenter(new Vector3()), offset: new Vector3() };
  });
  const moving = entries.filter(entry => !selection || selection.has(entry.piece.key));
  if (!moving.length) return entries;
  const size = bounds.getSize(new Vector3());
  const axis = longestAxis(size);
  const extent = size[axis];
  if (direction === 'radial' || direction === 'part-axis') {
    const center = bounds.getCenter(new Vector3());
    for (const entry of moving) {
      const radial = entry.center.clone().sub(center);
      if (direction === 'radial' && radial.lengthSq() > 1e-12) entry.offset.copy(radial).normalize();
      else {
        entry.offset.copy(partAxis(entry.piece)).transformDirection(entry.localToRoot);
        if (entry.offset.dot(radial) < 0) entry.offset.negate();
      }
      entry.offset.multiplyScalar(extent * 0.65);
    }
    return entries;
  }

  const axisName = direction === 'auto' ? defaultAxis ?? axis : direction[1];
  const positive = direction[0] !== '-';
  const [near, far, sign] = positive ? ['min', 'max', 1] : ['max', 'min', -1];
  const fixed = selection ? entries.filter(entry => !selection.has(entry.piece.key)) : [];
  const gap = extent * 0.18;
  moving.sort((a, b) => sign * (a.center[axisName] - b.center[axisName]));
  let limit = fixed.length ? fixed.reduce(
    (edge, entry) => sign * Math.max(sign * edge, sign * entry.box[far][axisName]), sign * -Infinity
  ) : moving[0].box[near][axisName];
  for (const entry of moving) {
    entry.offset[axisName] = sign * Math.max(0, sign * (limit - entry.box[near][axisName]) + gap);
    limit = entry.box[far][axisName] + entry.offset[axisName];
  }
  if (direction === 'auto' && !fixed.length) {
    const shift = (moving[0].offset[axisName] + moving.at(-1).offset[axisName]) / 2;
    for (const entry of moving) entry.offset[axisName] -= shift;
  }
  return entries;
}

export function createPartPreview(root, byKey, defaultAxis) {
  const data = new Map();
  const meshData = new WeakMap();
  const displays = new Map();
  const hits = new Map();
  function detected() {
    if (!data.size) for (const [key, mesh] of byKey) {
      const count = Math.floor((mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3);
      if (!count) continue;
      const groups = connectedFaces(mesh.geometry, count);
      const split = groups.map((faces, i) => pieceData(key, mesh, faces, i));
      const all = groups.length === 1 ? split[0] : pieceData(key, mesh, Array.from({ length: count }, (_, i) => i), null);
      const byFace = new Array(count);
      for (const piece of split) for (const face of piece.faces) byFace[face] = piece;
      const item = { all, split, byFace };
      data.set(key, item);
      meshData.set(mesh, item);
    }
    return [...data.values()];
  }
  const parts = split => detected().flatMap(mesh => split ? mesh.split : [mesh.all]);

  function reset() {
    for (const [mesh, display] of displays) {
      mesh.layers.mask = display.mask;
      for (const proxy of display.pieces.values()) {
        proxy.removeFromParent();
        proxy.geometry.dispose();
      }
    }
    displays.clear();
    hits.clear();
  }

  let previousSplit;
  function set(amount, { keys, direction = 'auto', split = true } = {}) {
    if (!Number.isFinite(amount) || amount < 0 || amount > 1) throw new RangeError('Explosion amount must be between 0 and 1.');
    if (!allowedDirections.includes(direction)) throw new RangeError('Unknown explosion direction.');
    const selection = keys == null ? null : new Set(keys);
    if (!amount || selection?.size === 0) { reset(); return; }
    if (split !== previousSplit) reset();
    previousSplit = split;
    const pieces = parts(split);
    if (pieces.length < 2) return;
    const entries = layout(root, pieces, selection, direction, defaultAxis);
    if (!entries.some(entry => entry.offset.lengthSq())) { reset(); return; }
    const displacement = new Vector3(), worldOrigin = new Vector3();
    for (const { piece, offset } of entries) {
      const { mesh } = piece;
      let display = displays.get(mesh);
      if (!display) {
        display = { mask: mesh.layers.mask, pieces: new Map() };
        displays.set(mesh, display);
        mesh.layers.mask = 0;
      }
      let proxy = display.pieces.get(piece);
      if (!proxy) {
        proxy = makeProxy(piece);
        proxy.layers.mask = display.mask;
        mesh.add(proxy);
        display.pieces.set(piece, proxy);
        hits.set(proxy, piece);
      }
      worldOrigin.setFromMatrixPosition(root.matrixWorld);
      displacement.copy(offset).multiplyScalar(amount).applyMatrix4(root.matrixWorld);
      proxy.position.copy(mesh.worldToLocal(displacement)).sub(mesh.worldToLocal(worldOrigin));
      proxy.updateWorldMatrix(false, false);
    }
  }

  return {
    parts(split) {
      return parts(split).map(({ key, meshKey, mesh, faces }) => ({ key, meshKey, name: mesh.name, triangles: faces.length }));
    },
    partKey(mesh, face, split) {
      if (!data.size) detected();
      const item = meshData.get(mesh);
      return (split ? item?.byFace[face] : item?.all)?.key ?? null;
    },
    set, reset,
    mask(mesh) { return displays.get(mesh)?.mask ?? mesh.layers.mask; },
    setMask(mesh, mask) {
      const display = displays.get(mesh);
      if (!display) mesh.layers.mask = mask;
      else {
        display.mask = mask;
        for (const proxy of display.pieces.values()) proxy.layers.mask = mask;
      }
    },
    objects(mesh) {
      const display = displays.get(mesh);
      return display ? [...display.pieces.values()] : [mesh];
    },
    sourceHit(object, face) {
      const piece = hits.get(object);
      return piece ? { mesh: piece.mesh, face: piece.faces[face] } : { mesh: object, face };
    },
    surfaceObject(mesh, face) {
      const display = displays.get(mesh);
      if (!display) return mesh;
      const item = meshData.get(mesh);
      return display.pieces.get(previousSplit ? item.byFace[face] : item.all) ?? mesh;
    }
  };
}
