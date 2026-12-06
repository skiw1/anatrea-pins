// Keep labels in vertical order. Reserve one row for the active pin on a crowded screen.
export function layoutLabels(points, height, pitch = 28) {
  const capacity = Math.floor(height / pitch);
  if (!capacity) return [];
  const rows = [...points].sort((a, b) => Number(b.active) - Number(a.active) ||
    Number(a.occluded) - Number(b.occluded)).slice(0, capacity).sort((a, b) => a.y - b.y);
  let minimum = pitch / 2;
  return rows.map((row, i) => {
    const maximum = height - (rows.length - i - .5) * pitch;
    const labelY = Math.min(maximum, Math.max(minimum, row.y));
    minimum = labelY + pitch;
    return { ...row, labelY };
  });
}

const svgElement = tag => document.createElementNS('http://www.w3.org/2000/svg', tag);

export function createDynamicLabels(layer, canvasPane) {
  const svg = svgElement('svg');
  svg.setAttribute('aria-hidden', 'true');
  layer.append(svg);
  let entries = [], dirty = true, lastUpdate = -Infinity;
  return {
    invalidate() { dirty = true; },
    set(pins) {
      if (!entries.length && !pins.length) return;
      svg.replaceChildren();
      layer.replaceChildren(svg);
      dirty = true;
      lastUpdate = -Infinity;
      entries = pins.map(pin => {
        const group = svgElement('g'), line = svgElement('line'), dot = svgElement('circle');
        dot.setAttribute('r', '3.5');
        group.append(line, dot);
        svg.append(group);
        const badge = document.createElement('div'), number = document.createElement('b'), name = document.createElement('span');
        badge.className = 'pin-callout';
        number.textContent = pin.number;
        name.textContent = pin.label;
        badge.append(number, name);
        layer.append(badge);
        badge.classList.toggle('active', pin.active);
        group.classList.toggle('active', pin.active);
        return { ...pin, group, line, dot, badge };
      });
    },
    update(surface, camera, time) {
      if (!dirty || !entries.length || layer.hidden || time - lastUpdate < 32) return;
      dirty = false;
      lastUpdate = time;
      const width = canvasPane.clientWidth, height = canvasPane.clientHeight;
      const positions = surface.projectAnchors(camera, entries.map(entry => entry.anchor));
      const points = [];
      positions.forEach((point, index) => {
        if (point) points.push({ index, active: entries[index].active, occluded: point.occluded,
          x: (point.x + 1) * width / 2, y: (1 - point.y) * height / 2 });
      });
      const rows = layoutLabels(points, height);
      const visible = new Set(rows.map(row => row.index));
      entries.forEach(({ group, badge }, index) => {
        badge.hidden = !visible.has(index);
        group.style.display = badge.hidden ? 'none' : '';
      });
      for (const { index, x, y, labelY, occluded } of rows) {
        const { group, badge, line, dot } = entries[index];
        badge.classList.toggle('occluded', occluded);
        group.classList.toggle('occluded', occluded);
        line.setAttribute('x1', x); line.setAttribute('y1', y);
        line.setAttribute('x2', width + 4); line.setAttribute('y2', labelY);
        dot.setAttribute('cx', x); dot.setAttribute('cy', y);
        badge.style.top = labelY + 'px';
      }
    }
  };
}
