// Procedural sound: a puttering engine, slipstream wind, and little
// confirmation chimes. No audio files — everything is oscillators and
// filtered noise, started on the first user gesture.

export class FlightAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a low-pass, pitch follows throttle.
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0.0;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 620;
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = "sawtooth";
    this.engineOsc.frequency.value = 74;
    const sub = ctx.createOscillator();
    sub.type = "square";
    sub.frequency.value = 37;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.5;
    this.engineOsc.connect(filter);
    sub.connect(subGain).connect(filter);
    filter.connect(this.engineGain).connect(this.master);
    this.engineOsc.start();
    sub.start();
    this.subOsc = sub;

    // Wind: looping noise, gain follows airspeed.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buffer;
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = buffer;
    windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = "bandpass";
    windFilter.frequency.value = 900;
    windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.0;
    windSrc.connect(windFilter).connect(this.windGain).connect(this.master);
    windSrc.start();
  }

  update(throttle, speed, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const on = flying && !this.muted;
    this.engineGain.gain.setTargetAtTime(on ? 0.055 + throttle * 0.075 : 0, t, 0.12);
    this.engineOsc.frequency.setTargetAtTime(64 + throttle * 58, t, 0.1);
    this.subOsc.frequency.setTargetAtTime(32 + throttle * 29, t, 0.1);
    this.windGain.gain.setTargetAtTime(on ? Math.min(0.16, speed / 620) : 0, t, 0.18);
  }

  tone(freq, at, dur, gain = 0.16, type = "sine") {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(g).connect(this.master);
    osc.start(at);
    osc.stop(at + dur + 0.05);
  }

  ringChime(multiplier) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const base = 660 + multiplier * 60;
    this.tone(base, t, 0.32);
    this.tone(base * 1.5, t + 0.09, 0.42);
  }

  dropThump() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(150, t, 0.22, 0.22, "triangle");
    this.tone(880, t + 0.05, 0.3, 0.1);
  }

  splash() {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(1800, ctx.currentTime);
    f.frequency.exponentialRampToValueAtTime(240, ctx.currentTime + 0.7);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.3, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.8);
    src.connect(f).connect(g).connect(this.master);
    src.start();
    src.stop(ctx.currentTime + 0.85);
  }

  stallBeep() {
    if (!this.ctx) return;
    this.tone(1180, this.ctx.currentTime, 0.14, 0.07, "square");
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }
}
