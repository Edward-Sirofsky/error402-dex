// The melt: a small grid laid over the pack. Dragging adds heat, heat spreads and fades, and metal that stays hot long
// enough is gone for good. Pure arithmetic, so it can be tested without a screen.
export const GRID_W = 64, GRID_H = 96;
/** Share of the pack that has to be gone before the rest goes by itself. */
export const CATCH_AT = 0.15;

/** The way the torch takes when nobody holds it: three passes across the pack, top to bottom. `t` runs from 0 to 1. */
export const stroke = (t: number) => ({ u: 0.5 + 0.42 * Math.sin(t * Math.PI * 3 - Math.PI / 2), v: 0.86 - t * 0.72 });

export class HeatField {
  readonly heat = new Float32Array(GRID_W * GRID_H);
  readonly gone = new Float32Array(GRID_W * GRID_H);
  readonly bytes = new Uint8Array(GRID_W * GRID_H * 4);
  private next = new Float32Array(GRID_W * GRID_H);
  /** 0 while the visitor is melting it, 1 once the rest is melting by itself. */
  fire = 0;
  /** Share of the pack that is gone, 0 to 1. */
  melted = 0;

  reset() { this.heat.fill(0); this.gone.fill(0); this.bytes.fill(0); this.fire = 0; this.melted = 0; }

  /** Adds heat along a stroke. u and v run 0..1 across and up the pack. */
  torch(u0: number, v0: number, u1: number, v1: number, seconds: number) {
    const steps = Math.max(1, Math.ceil(Math.hypot((u1 - u0) * GRID_W, (v1 - v0) * GRID_H) / 2)), radius = 6.2;
    for (let s = 1; s <= steps; s++) {
      const cx = (u0 + (u1 - u0) * s / steps) * GRID_W, cy = (v0 + (v1 - v0) * s / steps) * GRID_H;
      for (let y = Math.max(0, Math.floor(cy - radius)); y <= Math.min(GRID_H - 1, cy + radius); y++)
        for (let x = Math.max(0, Math.floor(cx - radius)); x <= Math.min(GRID_W - 1, cx + radius); x++) {
          const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / radius;
          if (d < 1) { const i = y * GRID_W + x; this.heat[i] = Math.min(1.25, this.heat[i] + (1 - d * d) * (0.2 + seconds * 5)); }
        }
    }
  }

  step(seconds: number) {
    const dt = Math.min(0.05, seconds), { heat, gone, next, bytes } = this, spread = Math.min(0.24, dt * 9), fade = Math.exp(-dt * (this.fire ? 0.1 : 0.85));
    let count = 0;
    for (let y = 0; y < GRID_H; y++) for (let x = 0; x < GRID_W; x++) {
      const i = y * GRID_W + x, l = x ? i - 1 : i, r = x < GRID_W - 1 ? i + 1 : i, d = y ? i - GRID_W : i, u = y < GRID_H - 1 ? i + GRID_W : i;
      let h = heat[i] + (heat[l] + heat[r] + heat[d] + heat[u] - 4 * heat[i]) * spread;
      if (this.fire) h += dt * (Math.max(gone[l], gone[r], gone[d], gone[u]) > 0.45 ? 18 : 1);
      next[i] = Math.min(1.25, h * fade);
      gone[i] = Math.min(1, gone[i] + Math.max(0, next[i] - 0.62) * dt * (this.fire ? 18 : 4.4));
      if (gone[i] > 0.5) count++;
      bytes[i * 4] = Math.min(255, next[i] * 255); bytes[i * 4 + 1] = gone[i] * 255; bytes[i * 4 + 3] = 255;
    }
    this.heat.set(next); this.melted = count / heat.length;
  }
  /** A random point on the melting edge, or null when nothing is melting. */
  edge(random: () => number = Math.random): { u: number; v: number } | null {
    for (let tries = 0; tries < 40; tries++) {
      const i = Math.floor(random() * this.gone.length);
      if (this.gone[i] > 0.12 && this.gone[i] < 0.75) return { u: (i % GRID_W + 0.5) / GRID_W, v: (Math.floor(i / GRID_W) + 0.5) / GRID_H };
    }
    return null;
  }
}
