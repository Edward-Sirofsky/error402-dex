// Sound for the Packs page. Almost all of it is generated while it plays, so it can follow the visitor: the torch gets
// louder and brighter with their hand, and each step of heat climbs in pitch. Two short recordings add weight to the hit.
import type { Tier } from '../../../packs/src/types';

const KEY = 'error402-sound';
const remembered = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };
// D minor, open voicing: calm at the bottom, bright at the top.
const STEP = [146.83, 220, 293.66, 440];
const CHORD: Record<Tier, number[]> = { common: [293.66, 440], uncommon: [293.66, 440, 587.33], rare: [293.66, 440, 587.33, 698.46, 880], epic: [293.66, 440, 587.33, 698.46, 880, 1174.66, 1396.91] };

export class PackSound {
  on = remembered();
  private ctx: BaseAudioContext | null = null;
  private out!: GainNode; private hall!: ConvolverNode; private hiss!: AudioBuffer;
  private clips: Record<string, AudioBuffer> = {};
  private flame: { gain: GainNode; tone: BiquadFilterNode; low: GainNode; stop: () => void } | null = null;
  private crackle = 0; private knocked = -1;

  /** Pass an offline context to render the sounds to a file or measure them. */
  constructor(offline?: BaseAudioContext) { if (offline) { this.on = true; this.ctx = offline; this.build(offline); } }

  toggle() { this.on = !this.on; try { localStorage.setItem(KEY, this.on ? 'on' : 'off'); } catch {} if (this.ctx) this.out.gain.setTargetAtTime(this.on ? 0.74 : 0, this.ctx.currentTime, 0.03); return this.on; }

  /** Browsers only allow sound after a click, so this runs from one. */
  wake() {
    if (this.ctx) { if (this.ctx instanceof AudioContext && this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    if (typeof AudioContext === 'undefined') return;
    const ctx = new AudioContext(); this.ctx = ctx; this.build(ctx);
    for (const name of ['impact', 'sparkle']) void fetch(`/sfx/${name}.mp3`).then(r => r.arrayBuffer()).then(b => ctx.decodeAudioData(b)).then(b => { this.clips[name] = b; }).catch(() => undefined);
  }
  private build(ctx: BaseAudioContext) {
    const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -10; limit.ratio.value = 8; limit.attack.value = 0.002; limit.release.value = 0.18;
    this.out = ctx.createGain(); this.out.gain.value = this.on ? 0.74 : 0; 
    const trim = ctx.createGain(); trim.gain.value = 0.84; // the limiter lets the first instant of a loud hit through, so leave it some room
    this.out.connect(limit).connect(trim).connect(ctx.destination);
    const n = ctx.sampleRate * 2; this.hiss = ctx.createBuffer(1, n, ctx.sampleRate); const d = this.hiss.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const len = Math.floor(ctx.sampleRate * 3.2), room = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const r = room.getChannelData(c); let low = 0; for (let i = 0; i < len; i++) { const k = i / len; low += ((Math.random() * 2 - 1) - low) * (0.75 - k * 0.6); r[i] = low * (1 - k) ** 2.8; } }
    this.hall = ctx.createConvolver(); this.hall.buffer = room; const wet = ctx.createGain(); wet.gain.value = 0.55; this.hall.connect(wet).connect(this.out);
  }
  private ready() { return this.on && this.ctx ? this.ctx : null; }
  private shape(at: number, peak: number, attack: number, decay: number, wet = 0) {
    const g = this.ctx!.createGain(); g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), at + attack); g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay); g.connect(this.out);
    if (wet) { const w = this.ctx!.createGain(); w.gain.value = wet; g.connect(w).connect(this.hall); }
    return g;
  }
  private air(at: number, seconds: number, peak: number, from: number, to: number, q = 0.8, wet = 0.2, attack = seconds * 0.4) {
    const c = this.ctx!, s = c.createBufferSource(), f = c.createBiquadFilter(); s.buffer = this.hiss; s.loop = true; s.playbackRate.value = 0.8 + Math.random() * 0.4;
    f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(from, at); f.frequency.exponentialRampToValueAtTime(to, at + seconds);
    s.connect(f).connect(this.shape(at, peak, attack, seconds - attack, wet)); s.start(at, Math.random()); s.stop(at + seconds + 0.05);
  }
  private tone(at: number, hz: number, peak: number, attack: number, decay: number, { type = 'sine' as OscillatorType, to = hz, wet = 0.4, detune = 0 } = {}) {
    const o = this.ctx!.createOscillator(); o.type = type; o.detune.value = detune; o.frequency.setValueAtTime(hz, at); if (to !== hz) o.frequency.exponentialRampToValueAtTime(to, at + attack + decay * 0.7);
    o.connect(this.shape(at, peak, attack, decay, wet)); o.start(at); o.stop(at + attack + decay + 0.05);
  }
  /** Struck metal: partials that do not line up, which is what makes it read as metal and not as a bell. */
  private metal(at: number, hz: number, peak: number, decay: number) { [[1, 1], [2.76, 0.5], [5.4, 0.28], [8.93, 0.12]].forEach(([ratio, level], i) => this.tone(at, hz * ratio, peak * level, 0.002, decay / (1 + i * 0.7), { wet: 0.5 })); }
  private clip(name: string, at: number, level: number, rate = 1) { const b = this.clips[name]; if (!b) return; const s = this.ctx!.createBufferSource(), g = this.ctx!.createGain(); s.buffer = b; s.playbackRate.value = rate; g.gain.value = level; s.connect(g).connect(this.out); g.connect(this.hall); s.start(at); }

  brush() { const c = this.ready(); if (c) this.air(c.currentTime, 0.14, 0.2, 5200, 3400, 1.4, 0.1); }
  knock(speed: number) { const c = this.ready(); if (!c || c.currentTime - this.knocked < 0.07) return; this.knocked = c.currentTime; this.metal(c.currentTime, 420 + Math.random() * 160, Math.min(0.16, speed * 0.012), 0.35); }
  whoosh(level = 0.6) { const c = this.ready(); if (c) this.air(c.currentTime, 0.5, 0.75 * level, 500, 1900, 0.9, 0.3); }
  clear() { const c = this.ready(); if (!c) return; const t = c.currentTime; for (let i = 0; i < 4; i++) this.air(t + i * 0.09, 0.55, 0.1, 380 + i * 160, 2200, 1, 0.35); this.tone(t, 58, 0.26, 0.7, 0.55, { to: 38, wet: 0.2 }); }
  land() { const c = this.ready(); if (!c) return; const t = c.currentTime; this.tone(t, 96, 0.62, 0.004, 0.6, { to: 34, wet: 0.25 }); this.metal(t, 233, 0.12, 1.5); this.air(t, 0.2, 0.16, 1800, 400, 0.7, 0.3, 0.004); }

  torch(on: boolean) {
    if (!on) { this.flame?.stop(); this.flame = null; return; }
    const c = this.ready(); if (!c || this.flame) return;
    const s = c.createBufferSource(), tone = c.createBiquadFilter(), gain = c.createGain(), o = c.createOscillator(), low = c.createGain();
    s.buffer = this.hiss; s.loop = true; tone.type = 'bandpass'; tone.Q.value = 0.55; tone.frequency.value = 2600; gain.gain.value = 0; s.connect(tone).connect(gain).connect(this.out);
    o.type = 'sawtooth'; o.frequency.value = 55; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 150; low.gain.value = 0; o.connect(f).connect(low).connect(this.out); s.start(); o.start();
    this.flame = { gain, tone, low, stop: () => { const t = c.currentTime; gain.gain.setTargetAtTime(0, t, 0.1); low.gain.setTargetAtTime(0, t, 0.12); s.stop(t + 0.7); o.stop(t + 0.7); } };
  }
  /** level: how hard the visitor is working the torch. melted: how much of the pack is gone. */
  torchLevel(level: number, melted: number) {
    const c = this.ready(), f = this.flame; if (!c || !f) return; const t = c.currentTime;
    f.gain.gain.setTargetAtTime(level * 0.17 + melted * 0.22, t, 0.05); f.tone.frequency.setTargetAtTime(1900 + level * 2400 + melted * 2600, t, 0.06); f.low.gain.setTargetAtTime(level * 0.13 + melted * 0.3, t, 0.08);
    if (level > 0.1 && t > this.crackle) { this.crackle = t + 0.03 + Math.random() * 0.11; this.air(t, 0.03 + Math.random() * 0.04, 0.05 + Math.random() * 0.1 * level, 3000 + Math.random() * 5000, 1500, 3, 0.15, 0.002); }
  }
  /** The pack catches and goes by itself. */
  catch() { const c = this.ready(); if (!c) return; const t = c.currentTime; this.air(t, 1.25, 0.36, 260, 3800, 0.6, 0.4, 0.85); this.tone(t, 41, 0.42, 0.9, 0.5, { to: 82, wet: 0.2 }); for (const d of [-8, 8]) this.tone(t, 110, 0.05, 1, 0.3, { type: 'sawtooth', to: 440, wet: 0.5, detune: d }); }
  step(index: number, last: boolean) {
    const c = this.ready(); if (!c) return; const t = c.currentTime, hz = STEP[index];
    this.tone(t, 62 + index * 9, 0.5, 0.004, 0.42, { to: 36, wet: 0.2 }); this.metal(t, hz * 2, 0.1 + index * 0.02, last ? 2.6 : 1);
    for (const d of [-5, 5]) this.tone(t, hz, 0.075, 0.03, last ? 2.2 : 0.8, { type: 'triangle', wet: 0.7, detune: d });
  }
  turn() { const c = this.ready(); if (!c) return; const t = c.currentTime; this.air(t, 0.5, 0.22, 420, 4200, 0.8, 0.3, 0.36); this.tone(t, 70, 0.2, 0.36, 0.1, { to: 180, wet: 0.2 }); }
  hit(tier: Tier) {
    const c = this.ready(); if (!c) return; const t = c.currentTime, size = { common: 0.42, uncommon: 0.6, rare: 0.85, epic: 1 }[tier], chord = CHORD[tier], tail = 1.1 + size * 2.6;
    this.tone(t, 130, 0.85 * size, 0.003, 0.5 + size, { to: 30, wet: 0.3 }); this.air(t, 0.35 + size * 0.7, 0.36 * size, 5200, 240, 0.5, 0.6, 0.003); this.clip('impact', t, 0.55 * size, 0.94);
    chord.forEach((hz, i) => { for (const d of [-6, 6]) this.tone(t + 0.03 + i * 0.055, hz, 0.07 * (1 - i * 0.07), 0.012, tail, { type: 'triangle', wet: 0.9, detune: d }); if (i > 1) this.metal(t + 0.05 + i * 0.055, hz, 0.035, tail * 0.7); });
    if (size > 0.8) { this.clip('sparkle', t + 0.4, 0.3 * size); this.tone(t + 0.02, 36.7, 0.4 * size, 0.05, 2.4, { wet: 0.2 }); }
    this.air(t + 0.15, 1.6, 0.045, 7800, 2600, 1.2, 0.5, 0.1); // the picture cooling down
  }
  /** A card is sold: three struck coins and a breath of air. */
  sell() { const c = this.ready(); if (!c) return; const t = c.currentTime; [1174.66, 1567.98, 2349.32].forEach((hz, i) => this.metal(t + i * 0.075, hz, 0.085 - i * 0.012, 0.7 + i * 0.25)); this.air(t, 0.7, 0.16, 900, 6800, 0.8, 0.4, 0.16); this.tone(t, 98, 0.3, 0.005, 0.35, { to: 49, wet: 0.2 }); }
  dispose() { this.flame?.stop(); this.flame = null; if (this.ctx instanceof AudioContext) void this.ctx.close(); this.ctx = null; }
}
