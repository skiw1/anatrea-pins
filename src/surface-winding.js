import { Box3, Vector3 } from 'three';

export function weldedVertexIds(position) {
  const bounds = new Box3().setFromBufferAttribute(position);
  const extent = bounds.getSize(new Vector3()).toArray();
  const tolerance = Math.max(...extent) * 1e-6;

  const grid = new Map();
  const vertexIds = new Uint32Array(position.count);
  const point = new Vector3();
  if (!(tolerance > 0) || !Number.isFinite(tolerance)) return vertexIds;
  let nextId = 0;
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i).sub(bounds.min).divideScalar(tolerance);
    const x = Math.floor(point.x), y = Math.floor(point.y), z = Math.floor(point.z);
    let found;
    for (let dx = -1; dx <= 1 && !found; dx++) {
      const column = grid.get(x + dx);
      if (!column) continue;
      for (let dy = -1; dy <= 1 && !found; dy++) {
        const row = column.get(y + dy);
        if (!row) continue;
        for (let dz = -1; dz <= 1 && !found; dz++) {
          found = row.get(z + dz)?.find(vertex => vertex.point.distanceToSquared(point) <= 1);
        }
      }
    }
    if (!found) {
      if (!grid.has(x)) grid.set(x, new Map());
      const column = grid.get(x);
      if (!column.has(y)) column.set(y, new Map());
      const row = column.get(y);
      if (!row.has(z)) row.set(z, []);
      found = { id: nextId++, point: point.clone() };
      row.get(z).push(found);
    }
    vertexIds[i] = found.id;
  }
  return vertexIds;
}

export function triangleTopology(geometry) {
  const { index, attributes: { position } } = geometry;
  const triangleCount = Math.floor((index?.count ?? position.count) / 3);
  // Weld seam vertices for orientation analysis only. Triangle indices never change.
  const vertexIds = weldedVertexIds(position);
  const vertex = offset => index ? index.getX(offset) : offset;
  const edges = new Map();
  const open = new Uint8Array(triangleCount);
  const neighbours = Array.from({ length: triangleCount }, () => []);
  for (let face = 0; face < triangleCount; face++) {
    const vertices = [0, 1, 2].map(corner => vertexIds[vertex(face * 3 + corner)]);
    if (new Set(vertices).size !== 3) {
      open[face] = 1;
      continue;
    }
    for (let side = 0; side < 3; side++) {
      const a = vertices[side], b = vertices[(side + 1) % 3];
      const ascending = a < b;
      const key = ascending ? `${a},${b}` : `${b},${a}`;
      if (!edges.has(key)) edges.set(key, []);
      edges.get(key).push({ face, ascending, side, opposite: vertices[(side + 2) % 3] });
    }
  }
  for (const incidences of edges.values()) {
    if (incidences.length !== 2 || incidences[0].opposite === incidences[1].opposite) {
      for (const { face } of incidences) open[face] = 1;
      continue;
    }
    const [a, b] = incidences;
    const sign = a.ascending === b.ascending ? -1 : 1;
    neighbours[a.face].push({ face: b.face, sign, side: a.side });
    neighbours[b.face].push({ face: a.face, sign, side: b.side });
  }
  return { neighbours, open };
}

export function closedTriangleSigns(geometry, topology = triangleTopology(geometry)) {
  const { neighbours, open } = topology;
  const triangleCount = neighbours.length;
  const { index, attributes: { position } } = geometry;
  const vertex = offset => index ? index.getX(offset) : offset;
  const outward = new Int8Array(triangleCount);
  const consistent = new Int8Array(triangleCount);
  const origin = new Vector3(), a = new Vector3(), b = new Vector3(), c = new Vector3();
  for (let start = 0; start < triangleCount; start++) {
    if (consistent[start]) continue;
    const component = [start];
    consistent[start] = 1;
    origin.fromBufferAttribute(position, vertex(start * 3));
    let closed = true, volume = 0, magnitude = 0;
    for (const face of component) {
      if (open[face]) closed = false;
      for (const edge of neighbours[face]) {
        const sign = consistent[face] * edge.sign;
        if (!consistent[edge.face]) {
          consistent[edge.face] = sign;
          component.push(edge.face);
        } else if (consistent[edge.face] !== sign) closed = false;
      }
      a.fromBufferAttribute(position, vertex(face * 3)).sub(origin);
      b.fromBufferAttribute(position, vertex(face * 3 + 1)).sub(origin);
      c.fromBufferAttribute(position, vertex(face * 3 + 2)).sub(origin);
      const contribution = a.dot(b.cross(c)) * consistent[face];
      volume += contribution;
      magnitude += Math.abs(contribution);
    }
    if (closed && Math.abs(volume) > 32 * Number.EPSILON * magnitude) {
      for (const face of component) outward[face] = consistent[face] * Math.sign(volume);
    }
  }
  return outward;
}
