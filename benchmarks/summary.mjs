export function distribution(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  if (!n) return {n};
  const quantile = p => sorted[Math.ceil(n * p) - 1];
  return {n, median: (sorted[Math.floor((n - 1) / 2)] + sorted[Math.ceil((n - 1) / 2)]) / 2,
    p90: quantile(.9), p95: quantile(.95), p99: n >= 100 ? quantile(.99) : null, max: sorted[n - 1]};
}
