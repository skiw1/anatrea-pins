import { Line3, Matrix3, Vector3 } from 'three';
import { normalizeRanges } from './area-ranges.js';

// Distances are in scene units, measured on the assembled mesh. Ignore translations
// (including preview offsets), but account for inherited non-uniform scaling.
export function createAreaTools(meshKey, mesh, neighbours, triangleAt, displayFor) {
  const linear = new Matrix3();
  function updateMetric() {
    mesh.updateWorldMatrix(true, false);
    linear.setFromMatrix4(mesh.matrixWorld);
  }
  function triangle(face) {
    const tri = triangleAt(mesh, face);
    for (const vertex of [tri.a, tri.b, tri.c]) vertex.applyMatrix3(linear);
    return tri;
  }
  function checkHit(hit) {
    if (hit?.mesh !== meshKey || !Number.isInteger(hit.triangle) || !neighbours[hit.triangle] ||
        !Array.isArray(hit.weights) || hit.weights.length !== 3 ||
        !hit.weights.every(n => Number.isFinite(n) && n >= 0 && n <= 1) ||
        Math.abs(hit.weights.reduce((a, b) => a + b, 0) - 1) > 1e-6 ||
        ![-1, 1].includes(hit.normalSign)) throw new RangeError('Expected a surface hit on this mesh.');
    updateMetric();
  }
  const toRanges = faces => normalizeRanges(Array.from(faces, face => [face, face]));
  function checkedRanges(ranges) {
    const runs = normalizeRanges(ranges);
    if (!runs.length || runs.at(-1)[1] >= neighbours.length) throw new RangeError('Expected painted triangles on this mesh.');
    return runs;
  }

  return {
    patches(ranges) {
      const selected = new Set();
      for (const [lo, hi] of checkedRanges(ranges)) {
        for (let face = lo; face <= hi; face++) selected.add(face);
      }
      const groups = new Map();
      for (const face of selected) {
        const display = displayFor(face);
        if (!groups.has(display)) groups.set(display, { display, indices: [], boundaryMasks: [] });
        const group = groups.get(display);
        let mask = 7;
        for (const edge of neighbours[face]) {
          if (selected.has(edge.face)) mask &= ~(1 << edge.side);
        }
        group.boundaryMasks.push(mask);
        for (let corner = 0; corner < 3; corner++) {
          const offset = face * 3 + corner;
          group.indices.push(mesh.geometry.index?.getX(offset) ?? offset);
        }
      }
      return [...groups.values()];
    },
    brush(hit, radius) {
      checkHit(hit);
      if (!Number.isFinite(radius) || radius < 0) throw new RangeError('Brush radius must be nonnegative.');
      const start = triangle(hit.triangle);
      const point = new Vector3().addScaledVector(start.a, hit.weights[0])
        .addScaledVector(start.b, hit.weights[1]).addScaledVector(start.c, hit.weights[2]);
      const painted = new Set([hit.triangle]);
      if (!radius) return toRanges(painted);
      // Approximate surface distance by a polyline through shared edges. Each
      // segment stays inside one face; a shortcut through air is impossible.
      const queue = [{ face: hit.triangle, point, distance: 0 }];
      const best = new Map();
      for (const entry of queue) {
        if (entry.key !== undefined && entry.distance > best.get(entry.key)) continue;
        const tri = triangle(entry.face);
        const corners = [tri.a, tri.b, tri.c];
        for (const { face, side } of neighbours[entry.face]) {
          const edge = new Line3(corners[side], corners[(side + 1) % 3]);
          const crossing = edge.closestPointToPoint(point, true, new Vector3());
          const distance = entry.distance + entry.point.distanceTo(crossing);
          const key = entry.face * 3 + side;
          if (distance > radius || distance >= (best.get(key) ?? Infinity)) continue;
          best.set(key, distance);
          painted.add(face);
          queue.push({ face, point: crossing, distance, key });
        }
      }
      return toRanges(painted);
    },

    smooth(hit, degrees) {
      checkHit(hit);
      if (!Number.isFinite(degrees) || degrees < 0 || degrees > 180) throw new RangeError('Angle must be 0 to 180 degrees.');
      const threshold = Math.cos(degrees * Math.PI / 180);
      const normals = new Map();
      function normal(face) {
        if (!normals.has(face)) normals.set(face, triangle(face).getNormal(new Vector3()));
        return normals.get(face);
      }
      const visited = new Set([hit.triangle]);
      for (const face of visited) {
        for (const edge of neighbours[face]) {
          if (!visited.has(edge.face) && normal(face).dot(normal(edge.face)) * edge.sign >= threshold - 1e-12) {
            visited.add(edge.face);
          }
        }
      }
      return toRanges(visited);
    },

    anchor(ranges, reference) {
      checkHit(reference);
      const runs = checkedRanges(ranges);
      const center = new Vector3(), temp = new Vector3();
      let area = 0;
      for (const [lo, hi] of runs) for (let face = lo; face <= hi; face++) {
        const tri = triangle(face);
        const weight = tri.getArea();
        center.addScaledVector(tri.getMidpoint(temp), weight);
        area += weight;
      }
      if (!(area > 0)) throw new RangeError('The selected triangles have no surface area.');
      center.divideScalar(area);
      let minimum = Infinity, selected, weights;
      for (const [lo, hi] of runs) for (let face = lo; face <= hi; face++) {
        const tri = triangle(face);
        if (!tri.getArea()) continue;
        tri.closestPointToPoint(center, temp);
        const distance = temp.distanceToSquared(center);
        if (distance >= minimum) continue;
        const barycentric = tri.getBarycoord(temp, new Vector3());
        if (!barycentric) continue;
        minimum = distance;
        selected = face;
        weights = barycentric.toArray().map(n => Math.min(1, Math.max(0, n)));
      }
      if (!weights) throw new RangeError('No stable anchor on the selected triangles.');
      const sum = weights.reduce((a, b) => a + b, 0);
      // Propagate the author's side across winding seams on open surfaces.
      const signs = new Map([[reference.triangle, reference.normalSign]]);
      for (const [face, sign] of signs) {
        if (signs.has(selected)) break;
        for (const edge of neighbours[face]) {
          if (!signs.has(edge.face)) signs.set(edge.face, sign * edge.sign);
        }
      }
      return { mesh: meshKey, triangle: selected, weights: weights.map(n => n / sum),
        normalSign: signs.get(selected) ?? reference.normalSign };
    }
  };
}
