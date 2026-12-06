// Inclusive runs of original triangle indices. Never expand imported runs during parsing.
export function normalizeRanges(ranges) {
  if (!Array.isArray(ranges)) throw new TypeError('Expected triangle ranges.');
  const sorted = ranges.map(range => {
    if (!Array.isArray(range) || range.length !== 2 ||
        !Number.isSafeInteger(range[0]) || !Number.isSafeInteger(range[1]) ||
        range[0] < 0 || range[1] < range[0]) throw new RangeError('Invalid triangle range.');
    return [...range];
  }).sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const range of sorted) {
    const last = merged.at(-1);
    if (last && range[0] <= last[1] + 1) last[1] = Math.max(last[1], range[1]);
    else merged.push(range);
  }
  return merged;
}

export function editAreaRanges(current, stroke, { erase = false } = {}) {
  if (!erase) return normalizeRanges([...current, ...stroke]);
  const cuts = normalizeRanges(stroke);
  const remaining = [];
  let i = 0;
  for (const [start, end] of normalizeRanges(current)) {
    let cursor = start;
    while (i < cuts.length && cuts[i][1] < cursor) i++;
    while (i < cuts.length && cuts[i][0] <= end) {
      const [lo, hi] = cuts[i];
      if (cursor < lo) remaining.push([cursor, lo - 1]);
      cursor = Math.max(cursor, hi + 1);
      if (hi >= end) break;
      i++;
    }
    if (cursor <= end) remaining.push([cursor, end]);
  }
  return remaining;
}
