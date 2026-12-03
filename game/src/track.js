// The circuit as a closed Catmull-Rom spline through its control points.
// Sampled every ~2 m into a flat table: position, heading, curvature.
// Every distance lookup is a table index, so the sim and the renderer agree.
export class Track {
  constructor(circuit) {
    this.circuit = circuit;
    this.pts = circuit.points;
    this.samples = [];
    this.build();
  }

  // Catmull-Rom point at parameter t across segment i.
  catmull(i, t) {
    const n = this.pts.length;
    const p0 = this.pts[(i - 1 + n) % n];
    const p1 = this.pts[i];
    const p2 = this.pts[(i + 1) % n];
    const p3 = this.pts[(i + 2) % n];
    const t2 = t * t;
    const t3 = t2 * t;
    const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
    const y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
    return [x, y];
  }

  build() {
    const n = this.pts.length;
    const raw = [];
    const PER_SEG = 40;
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < PER_SEG; k++) raw.push(this.catmull(i, k / PER_SEG));
    }
    // Cumulative distance, then resample to even 2 m spacing.
    const cum = [0];
    for (let i = 1; i <= raw.length; i++) {
      const a = raw[i - 1];
      const b = raw[i % raw.length];
      cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    this.length = cum[raw.length];
    const STEP_M = 2;
    const count = Math.floor(this.length / STEP_M);
    this.step = this.length / count;
    let j = 0;
    for (let i = 0; i < count; i++) {
      const d = i * this.step;
      while (j < raw.length - 1 && cum[j + 1] < d) j++;
      const f = (d - cum[j]) / Math.max(1e-9, cum[j + 1] - cum[j]);
      const a = raw[j];
      const b = raw[(j + 1) % raw.length];
      this.samples.push({ x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f, d });
    }
    // Heading and curvature per sample (central differences).
    const m = this.samples.length;
    for (let i = 0; i < m; i++) {
      const p = this.samples[(i - 1 + m) % m];
      const q = this.samples[(i + 1) % m];
      const s = this.samples[i];
      s.heading = Math.atan2(q.y - p.y, q.x - p.x);
      const h1 = Math.atan2(this.samples[(i + 1) % m].y - s.y, this.samples[(i + 1) % m].x - s.x);
      const h0 = Math.atan2(s.y - p.y, s.x - p.x);
      let dh = h1 - h0;
      while (dh > Math.PI) dh -= 2 * Math.PI;
      while (dh < -Math.PI) dh += 2 * Math.PI;
      s.curv = dh / (2 * this.step); // 1/metres, signed
    }
    this.count = m;
  }

  /** Sample at distance d (wraps). Returns {x, y, heading, curv}. */
  at(d) {
    const w = ((d % this.length) + this.length) % this.length;
    const i = Math.floor(w / this.step) % this.count;
    return this.samples[i];
  }

  /** Curvature a little ahead of d, the most a car must respect. */
  curvAhead(d, lookM) {
    let worst = 0;
    const steps = Math.max(1, Math.round(lookM / this.step));
    const i0 = Math.floor((((d % this.length) + this.length) % this.length) / this.step);
    for (let k = 0; k <= steps; k++) {
      const c = Math.abs(this.samples[(i0 + k) % this.count].curv);
      if (c > worst) worst = c;
    }
    return worst;
  }

  /** World position of a car at (s along track, lat metres from centreline). */
  place(s, lat) {
    const p = this.at(s);
    const nx = -Math.sin(p.heading);
    const ny = Math.cos(p.heading);
    return { x: p.x + nx * lat, y: p.y + ny * lat, heading: p.heading };
  }
}
