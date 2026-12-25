// Sound for the Packs page. Almost all of it is generated while it plays, so it can follow the visitor: the torch gets
// louder and brighter with their hand, and each step of heat climbs in pitch. Two short recordings add weight to the hit.
// Every rarity has its own instrument, so it can be told with closed eyes: common is wood, uncommon is glass, rare is brass
// and epic is the whole orchestra with a choir. Each one is louder, longer and higher than the one before.
import type { Tier } from '../../../packs/src/types';
import { feel } from '../in-app';

const KEY = 'error402-sound';
const remembered = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };
// D minor, open voicing: calm at the bottom, bright at the top.
const STEP = [146.83, 220, 293.66, 440];
const N = { D2: 73.42, A2: 110, Bb2: 116.54, C3: 130.81, D3: 146.83, F3: 174.61, G3: 196, A3: 220, Bb3: 233.08, C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, Fs4: 369.99, G4: 392, A4: 440, Bb4: 466.16, C5: 523.25, D5: 587.33, E5: 659.25, Fs5: 739.99, A5: 880, D6: 1174.66, E6: 1318.51, Fs6: 1479.98, A6: 1760, D7: 2349.32 };

export class PackSound {
  on = remembered();
  private ctx: BaseAudioContext | null = null;
  private out!: GainNode; private hall!: ConvolverNode; private hiss!: AudioBuffer;
  private clips: Record<string, AudioBuffer> = {};
  private flame: { gain: GainNode; tone: BiquadFilterNode; low: GainNode; stop: () => void } | null = null;
  /** Where notes go. The music of a card gets a bus of its own, so it can fade when the next one starts. */
  private bus!: AudioNode; private echo!: AudioNode; private music: { dry: GainNode; wet: GainNode }[] = [];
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
    this.hall = ctx.createConvolver(); this.hall.buffer = room; const wet = ctx.createGain(); wet.gain.value = 0.55; this.hall.connect(wet).connect(this.out); this.bus = this.out; this.echo = this.hall;
  }
  /** Nobody has touched the page yet, for example right after opening a friend's link: the browser keeps it silent. */
  get asleep() { return typeof AudioContext !== 'undefined' && this.ctx instanceof AudioContext && this.ctx.state === 'suspended' && navigator.userActivation?.hasBeenActive === false; }
  // What is played while it is asleep would all sound at once later on, so it is left out.
  private ready() { return this.on && this.ctx && !this.asleep ? this.ctx : null; }
  private shape(at: number, peak: number, attack: number, decay: number, wet = 0) {
    const g = this.ctx!.createGain(); g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), at + attack); g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay); g.connect(this.bus);
    if (wet) { const w = this.ctx!.createGain(); w.gain.value = wet; g.connect(w).connect(this.echo); }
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
  private clip(name: string, at: number, level: number, rate = 1) { const b = this.clips[name]; if (!b) return; const s = this.ctx!.createBufferSource(), g = this.ctx!.createGain(); s.buffer = b; s.playbackRate.value = rate; g.gain.value = level; s.connect(g).connect(this.bus); g.connect(this.echo); s.start(at); }

  brush() { const c = this.ready(); if (c) this.air(c.currentTime, 0.14, 0.2, 5200, 3400, 1.4, 0.1); }
  knock(speed: number) { const c = this.ready(); if (!c || c.currentTime - this.knocked < 0.07) return; this.knocked = c.currentTime; this.metal(c.currentTime, 420 + Math.random() * 160, Math.min(0.16, speed * 0.012), 0.35); }
  whoosh(level = 0.6) { const c = this.ready(); if (c) this.air(c.currentTime, 0.5, 0.75 * level, 500, 1900, 0.9, 0.3); }
  clear() { const c = this.ready(); if (!c) return; const t = c.currentTime; for (let i = 0; i < 4; i++) this.air(t + i * 0.09, 0.55, 0.1, 380 + i * 160, 2200, 1, 0.35); this.tone(t, 58, 0.26, 0.7, 0.55, { to: 38, wet: 0.2 }); }
  land() { feel('press'); const c = this.ready(); if (!c) return; const t = c.currentTime; this.tone(t, 96, 0.62, 0.004, 0.6, { to: 34, wet: 0.25 }); this.metal(t, 233, 0.12, 1.5); this.air(t, 0.2, 0.16, 1800, 400, 0.7, 0.3, 0.004); }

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
  // ---- One instrument per rarity
  private wood(at: number, hz: number, peak: number) { this.tone(at, hz, peak, 0.003, 0.42, { wet: 0.35 }); this.tone(at, hz * 3.93, peak * 0.3, 0.002, 0.09, { wet: 0.2 }); this.air(at, 0.03, peak * 0.5, 2400, 1200, 1.2, 0.1, 0.002); }
  private glass(at: number, hz: number, peak: number, decay = 1.6) { [[1, 1], [2.01, 0.42], [3.03, 0.2], [4.72, 0.09]].forEach(([ratio, level], i) => this.tone(at, hz * ratio, peak * level, 0.003, decay / (1 + i * 0.6), { wet: 0.9, detune: i % 2 ? 4 : -3 })); }
  private horns(at: number, notes: number[], peak: number, seconds: number, bright = 2600) {
    const c = this.ctx!, f = c.createBiquadFilter(), g = c.createGain(), w = c.createGain(); f.type = 'lowpass'; f.Q.value = 0.9;
    // Brass opens up as it is blown harder, then settles.
    f.frequency.setValueAtTime(280, at); f.frequency.exponentialRampToValueAtTime(bright, at + Math.min(0.12, seconds * 0.4)); f.frequency.exponentialRampToValueAtTime(bright * 0.42, at + seconds);
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(peak, at + 0.035); g.gain.setValueAtTime(peak, at + Math.max(0.04, seconds * 0.55)); g.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    w.gain.value = 0.5; f.connect(g).connect(this.bus); g.connect(w).connect(this.echo);
    for (const hz of notes) for (const d of [-7, 6]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.detune.value = d; o.frequency.setValueAtTime(hz * 0.975, at); o.frequency.exponentialRampToValueAtTime(hz, at + 0.05); o.connect(f); o.start(at); o.stop(at + seconds + 0.05); }
  }
  /** An open "ah": sawtooth voices with a slow vibrato through three resonances of the mouth. */
  private choir(at: number, notes: number[], peak: number, seconds: number, attack = 0.22) {
    const c = this.ctx!, g = this.shape(at, peak, attack, seconds - attack, 1), sway = c.createOscillator(), depth = c.createGain(); sway.frequency.value = 5.1; depth.gain.value = 9; sway.connect(depth); sway.start(at); sway.stop(at + seconds + 0.05);
    const mouth = [[730, 7, 1], [1090, 9, 0.62], [2500, 10, 0.3]].map(([hz, q, level]) => { const f = c.createBiquadFilter(), l = c.createGain(); f.type = 'bandpass'; f.frequency.value = hz; f.Q.value = q; l.gain.value = level * 3; f.connect(l).connect(g); return f; });
    for (const hz of notes) for (const d of [-13, 0, 11]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz; o.detune.value = d; depth.connect(o.detune); for (const f of mouth) o.connect(f); o.start(at); o.stop(at + seconds + 0.05); }
  }
  private drum(at: number, hz: number, peak: number, decay = 0.9) { this.tone(at, hz * 1.7, peak, 0.003, decay, { to: hz, wet: 0.45 }); this.air(at, 0.07, peak * 0.35, 900, 260, 0.7, 0.3, 0.002); }
  private cymbal(at: number, peak: number, seconds: number) { this.air(at, seconds, peak, 9000, 5200, 0.4, 0.7, 0.004); this.air(at, seconds * 0.6, peak * 0.6, 6200, 3400, 0.5, 0.6, 0.004); }

  /** One step warmer. `landed` is the rarity when this is the last step: then its instrument answers for the first time. */
  step(index: number, landed: Tier | null) {
    feel('press');
    const c = this.ready(); if (!c) return; const t = c.currentTime, hz = STEP[index], last = landed !== null;
    this.tone(t, 62 + index * 9, 0.5, 0.004, 0.42, { to: 36, wet: 0.2 }); this.metal(t, hz * 2, 0.08 + index * 0.02, last ? 1.6 : 1);
    for (const d of [-5, 5]) this.tone(t, hz, 0.075, 0.03, last ? 1.4 : 0.8, { type: 'triangle', wet: 0.7, detune: d });
    if (landed === 'common') { this.wood(t + 0.05, N.D4, 0.22); this.wood(t + 0.15, N.A4, 0.2); }
    if (landed === 'uncommon') { this.glass(t + 0.05, N.A5, 0.1); this.glass(t + 0.17, N.D6, 0.09); }
    if (landed === 'rare') { this.drum(t, 73, 0.4); this.horns(t + 0.04, [N.D3, N.A3, N.D4], 0.05, 0.75, 1900); }
    if (landed === 'epic') { this.drum(t, 55, 0.5, 1.2); this.horns(t + 0.04, [N.D2, N.A2, N.D3, N.A3], 0.055, 1.1, 1700); this.choir(t + 0.1, [N.D4, N.A4], 0.03, 2, 0.6); }
  }
  /** The pressure before a further step: two heartbeats, closer together the warmer it already is. */
  strain(index: number) { const c = this.ready(); if (!c) return; const t = c.currentTime, long = 0.26 + index * 0.2; this.drum(t + 0.02, 48, 0.42, 0.22); this.drum(t + long * 0.5, 52, 0.5, 0.22); this.air(t, long, 0.1 + index * 0.05, 700, 3200 + index * 1500, 1.1, 0.3, long * 0.94); }
  /** A card that waits face down has a pulse. */
  pulse(tier: Tier) {
    const c = this.ready(); if (!c) return; const t = c.currentTime;
    if (tier === 'common') { this.wood(t, N.D4, 0.05); this.wood(t + 0.14, N.A4, 0.035); return; }
    if (tier === 'uncommon') { this.glass(t, N.A5, 0.045, 1.1); this.glass(t + 0.16, N.D6, 0.03, 1); return; }
    const big = tier === 'epic'; this.drum(t, 46, big ? 0.5 : 0.38, 0.26); this.drum(t + 0.17, 41, big ? 0.36 : 0.26, 0.3);
    if (big) { this.choir(t, [N.D4, N.A4], 0.012, 0.7, 0.2); this.glass(t + 0.3, N.D7, 0.012, 0.5); }
  }
  /** Everything is drawn in for `seconds`, then cut off dead: the silence in front of the hit. */
  breath(seconds: number) { const c = this.ready(); if (!c) return; const t = c.currentTime, up = seconds * 0.95; this.air(t, seconds, 0.3, 300, 6800, 0.7, 0.12, up); this.tone(t, 55, 0.24, up, 0.04, { to: 220, wet: 0.1 }); for (const d of [-9, 9]) this.tone(t, N.D4, 0.035, up, 0.04, { type: 'sawtooth', to: N.D5, wet: 0.15, detune: d }); }
  turn() { const c = this.ready(); if (!c) return; const t = c.currentTime; this.air(t, 0.5, 0.22, 420, 4200, 0.8, 0.3, 0.36); this.tone(t, 70, 0.2, 0.36, 0.1, { to: 180, wet: 0.2 }); }
  /** Starts a bus of its own for the music of one card. */
  private stage(play: () => void) {
    const c = this.ctx!, dry = c.createGain(), wet = c.createGain(); dry.connect(this.out); wet.connect(this.hall); this.music.push({ dry, wet }); if (this.music.length > 12) this.music.shift();
    this.bus = dry; this.echo = wet; try { play(); } finally { this.bus = this.out; this.echo = this.hall; }
  }
  /** The next card is coming: what is left of the last fanfare steps back. */
  hush() { const t = this.ctx?.currentTime ?? 0; for (const m of this.music) for (const g of [m.dry, m.wet]) g.gain.setTargetAtTime(0, t, 0.12); this.music = []; }
  /** The card shows its face. */
  hit(tier: Tier) {
    feel(tier);
    const c = this.ready(); if (!c) return; const t = c.currentTime;
    this.stage(() => {
      if (tier === 'common') {
        // A snap and a quick run up the bars that lands on a bright chord: small, but clearly a win.
        this.tone(t, 122, 0.52, 0.003, 0.6, { to: 40, wet: 0.25 }); this.clip('impact', t, 0.2, 1.22); this.air(t, 0.09, 0.3, 3200, 1500, 0.9, 0.4, 0.002); this.cymbal(t, 0.05, 0.8);
        [N.D4, N.Fs4, N.A4, N.D5, N.Fs5].forEach((hz, i) => this.wood(t + 0.02 + i * 0.062, hz, 0.24 - i * 0.012)); const u = t + 0.35; [N.D5, N.A5].forEach(hz => this.wood(u, hz, 0.17)); this.glass(u, N.D6, 0.05, 1.1); for (const d of [-6, 6]) this.tone(u, N.D4, 0.06, 0.015, 1.1, { type: 'triangle', wet: 0.8, detune: d }); this.drum(u, 82, 0.3, 0.5);
      }
      if (tier === 'uncommon') {
        // Glass running up two octaves, with a warm chord opening underneath.
        this.tone(t, 122, 0.64, 0.003, 0.9, { to: 35, wet: 0.3 }); this.clip('impact', t, 0.32, 1.08); this.cymbal(t, 0.085, 1.2);
        [N.D5, N.Fs5, N.A5, N.D6, N.Fs6, N.A6].forEach((hz, i) => this.glass(t + 0.03 + i * 0.052, hz, 0.13 - i * 0.011, 1.4 + i * 0.2)); const u = t + 0.34; this.drum(u, 78, 0.42, 0.8); this.horns(u, [N.D3, N.A3, N.D4, N.Fs4], 0.032, 1.3, 1500); [N.D6, N.A6, N.D7].forEach((hz, i) => this.glass(u + 0.02 + i * 0.09, hz, 0.07, 1.9)); this.clip('sparkle', u, 0.14);
      }
      if (tier === 'rare') {
        // Three short calls, then the chord.
        this.tone(t, 125, 0.74, 0.003, 1.1, { to: 31, wet: 0.3 }); this.clip('impact', t, 0.42, 0.98); this.cymbal(t, 0.12, 1.4);
        [N.D4, N.D4, N.A4].forEach((hz, i) => { this.horns(t + i * 0.113, [hz, hz / 2], 0.062, 0.12, 2800); this.drum(t + i * 0.113, 98, 0.18, 0.2); });
        const u = t + 0.34; this.drum(u, 73, 0.6, 1.1); this.cymbal(u, 0.13, 2); this.horns(u, [N.D3, N.A3, N.D4, N.Fs4, N.A4], 0.05, 1.9, 3000); [N.Fs5, N.A5, N.D6].forEach((hz, i) => this.glass(u + 0.05 + i * 0.08, hz, 0.055, 1.9));
      }
      if (tier === 'epic') {
        // Up through two chords and home on the third, each with its own ring of light: 0, 0.5 and 1 second.
        this.tone(t, 130, 0.78, 0.003, 1.9, { to: 27, wet: 0.35 }); this.tone(t + 0.02, 36.7, 0.42, 0.05, 2.6, { wet: 0.2 }); this.clip('impact', t, 0.48, 0.9); this.cymbal(t, 0.14, 1.6);
        this.drum(t, 58, 0.6); this.horns(t, [N.Bb2, N.F3, N.Bb3, N.D4, N.F4], 0.046, 0.46, 2900); this.choir(t, [N.Bb3, N.D4, N.F4], 0.03, 0.62, 0.05);
        this.drum(t + 0.5, 65, 0.6); this.horns(t + 0.5, [N.C3, N.G3, N.C4, N.E4, N.G4], 0.05, 0.46, 3300); this.choir(t + 0.5, [N.C4, N.E4, N.G4], 0.034, 0.62, 0.05); this.cymbal(t + 0.5, 0.09, 0.9);
        for (let i = 0; i < 9; i++) this.drum(t + 0.62 + i * 0.042, 73, 0.1 + i * 0.034, 0.14);
        const u = t + 1; this.clip('impact', u, 0.36, 0.84); this.tone(u, 98, 0.5, 0.003, 1.7, { to: 36.7, wet: 0.3 }); this.drum(u, 73, 0.48, 1.4); this.cymbal(u, 0.16, 3.2);
        this.horns(u, [N.D3, N.A3, N.D4, N.Fs4, N.A4, N.D5], 0.052, 2.9, 3600); this.choir(u, [N.D4, N.Fs4, N.A4, N.D5, N.Fs5], 0.05, 4, 0.1);
        [N.D5, N.E5, N.Fs5, N.A5, N.D6, N.E6, N.Fs6, N.A6, N.D7].forEach((hz, i) => this.glass(u + 0.06 + i * 0.062, hz, 0.06 - i * 0.003, 1.6)); this.clip('sparkle', u + 0.15, 0.32);
        for (let i = 0; i < 14; i++) this.glass(u + 1 + i * 0.17 + Math.random() * 0.1, [N.D6, N.Fs6, N.A6, N.D7][Math.floor(Math.random() * 4)], 0.02 * (1 - i / 16), 0.9); // the gold coming down
      }
      if (tier !== 'epic') this.air(t + 0.15, 1.4, 0.035, 7800, 2600, 1.2, 0.5, 0.1); // the picture cooling down
    });
  }
  /** The same voices, short and small, for cards that are turned over one after the other. */
  card(tier: Tier) {
    feel(tier === 'rare' || tier === 'epic' ? 'good' : 'press');
    const c = this.ready(); if (!c) return; const t = c.currentTime; this.tone(t, 84, 0.26, 0.003, 0.24, { to: 44, wet: 0.2 });
    this.stage(() => {
      if (tier === 'common') { this.wood(t, N.D4, 0.2); this.wood(t + 0.06, N.A4, 0.18); this.wood(t + 0.12, N.D5, 0.14); }
      if (tier === 'uncommon') { this.glass(t, N.A5, 0.17, 1.1); this.glass(t + 0.06, N.D6, 0.15, 1.2); this.glass(t + 0.12, N.Fs6, 0.12, 1.3); }
      if (tier === 'rare') { this.drum(t, 73, 0.4, 0.6); this.horns(t, [N.D4, N.Fs4, N.A4], 0.05, 0.7, 2800); this.glass(t + 0.08, N.D6, 0.05); }
      if (tier === 'epic') { this.clip('impact', t, 0.36, 0.95); this.drum(t, 73, 0.55, 1); this.cymbal(t, 0.12, 1.8); this.horns(t, [N.D3, N.A3, N.D4, N.Fs4, N.A4, N.D5], 0.048, 1.5, 3400); this.choir(t, [N.D4, N.Fs4, N.A4, N.D5], 0.04, 2.1, 0.08); [N.D6, N.Fs6, N.A6].forEach((hz, i) => this.glass(t + 0.1 + i * 0.07, hz, 0.05)); }
    });
  }
  // ---- Battles
  /** War drums under the start of a round. They get heavier as the battle goes on. */
  war(level: number) {
    const c = this.ready(); if (!c) return; const t = c.currentTime, beats = [0, 0.24, 0.36, 0.48, 0.72, 0.96, 1.08, 1.2, 1.32, 1.44];
    beats.forEach((at, i) => { const strong = i % 3 === 0; this.drum(t + at, strong ? 52 : 68, (strong ? 0.34 : 0.2) * (0.7 + level * 0.5), strong ? 0.5 : 0.24); });
    this.horns(t, level > 0.6 ? [N.D2, N.A2, N.D3] : [N.D2, N.A2], 0.026 + level * 0.02, 1.7, 700 + level * 700);
  }
  /** The wall between two players is pushed. */
  push(level: number) { const c = this.ready(); if (!c) return; const t = c.currentTime; this.air(t, 0.55, 0.16 + level * 0.12, 260, 2600, 0.7, 0.35, 0.3); this.tone(t, 52, 0.3 + level * 0.14, 0.2, 0.4, { to: 104, wet: 0.25 }); if (level > 0.8) { this.drum(t + 0.3, 60, 0.4, 0.7); this.horns(t + 0.28, [N.A3, N.D4], 0.045, 0.24, 2400); this.horns(t + 0.42, [N.D4, N.Fs4, N.A4], 0.05, 0.6, 2800); this.metal(t + 0.3, 330, 0.07, 1); } }
  /** Somebody takes a seat. */
  join() { feel('good'); const c = this.ready(); if (!c) return; const t = c.currentTime; this.drum(t, 70, 0.4, 0.5); this.glass(t + 0.04, N.D5, 0.08); this.glass(t + 0.14, N.A5, 0.08); }
  /** The last seconds before everybody opens. */
  count(last: boolean) { feel(last ? 'press' : 'step'); const c = this.ready(); if (!c) return; const t = c.currentTime; this.drum(t, last ? 60 : 82, last ? 0.5 : 0.3, last ? 0.8 : 0.25); this.wood(t, last ? N.D5 : N.D4, 0.12); }
  /** Lost: the light goes out of the chord. */
  fall() { const c = this.ready(); if (!c) return; const t = c.currentTime; this.stage(() => { this.tone(t, 110, 0.5, 0.004, 1.6, { to: 30, wet: 0.35 }); this.drum(t, 55, 0.4, 1); this.horns(t, [N.D3, N.F3, N.A3], 0.045, 0.7, 1300); this.horns(t + 0.55, [N.C3, N.E4 / 2, N.G3], 0.04, 0.7, 1000); this.horns(t + 1.1, [N.Bb2, N.D3, N.F3], 0.04, 1.9, 800); this.air(t, 1.8, 0.09, 2400, 260, 0.6, 0.5, 0.05); }); }
  /** A card is sold: three struck coins and a breath of air. */
  sell() { feel('good'); const c = this.ready(); if (!c) return; const t = c.currentTime; [1174.66, 1567.98, 2349.32].forEach((hz, i) => this.metal(t + i * 0.075, hz, 0.085 - i * 0.012, 0.7 + i * 0.25)); this.air(t, 0.7, 0.16, 900, 6800, 0.8, 0.4, 0.16); this.tone(t, 98, 0.3, 0.005, 0.35, { to: 49, wet: 0.2 }); }
  dispose() { this.flame?.stop(); this.flame = null; if (this.ctx instanceof AudioContext) void this.ctx.close(); this.ctx = null; }
}
