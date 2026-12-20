// All sound is synthesised with WebAudio — no audio files, no network.
// Engine putter, slipstream, beacon chimes, crate whistle, radio blips and
// the soft thump of skis on ice. Browsers require a gesture, so the context
// is created lazily on the first key press or click.

export class RescueAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
    this.propOsc = null;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.85;
    this.master.connect(ctx.destination);

    // Piston engine: two detuned saws through a lowpass, pitch follows rpm.
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.propOsc = ctx.createOscillator();
    this.propOsc.type = 'square';
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass'; engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain(); this.engineGain.gain.value = 0;
    this.engineOsc.connect(engineFilter);
    this.propOsc.connect(engineFilter);
    engineFilter.connect(this.engineGain); this.engineGain.connect(this.master);
    this.engineOsc.start(); this.propOsc.start();

    // Slipstream: looped filtered noise, gain follows airspeed.
    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource();
    source.buffer = noise; source.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass'; windFilter.frequency.value = 900; windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    source.connect(windFilter); windFilter.connect(this.windGain);
    this.windGain.connect(this.master);
    source.start();
    this.noiseBuffer = noise;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.85;
    return this.muted;
  }

  update(sortie) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = 28 + sortie.throttle * 74 + (sortie.onGround ? 0 : sortie.speed * 0.12);
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
    this.propOsc.frequency.setTargetAtTime(rpm * 2.02, t, 0.08);
    const engineLevel = sortie.fuel > 0 ? 0.015 + sortie.throttle * 0.075 : 0;
    this.engineGain.gain.setTargetAtTime(engineLevel, t, 0.1);
    this.windGain.gain.setTargetAtTime(Math.min(0.11, sortie.speed * 0.0016), t, 0.15);
  }

  tone(freq, seconds, type = 'sine', gain = 0.12, slideTo = null, delay = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), start + seconds);
    g.gain.setValueAtTime(gain, start);
    g.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    osc.connect(g); g.connect(this.master);
    osc.start(start); osc.stop(start + seconds + 0.05);
  }

  thump(strength = 0.3) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 180;
    const g = ctx.createGain();
    g.gain.setValueAtTime(strength, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.45);
    source.connect(filter); filter.connect(g); g.connect(this.master);
    source.start(); source.stop(ctx.currentTime + 0.5);
  }

  event(kind) {
    if (!this.ctx) return;
    if (kind === 'ring') { this.tone(880, 0.22, 'sine', 0.13); this.tone(1318, 0.34, 'sine', 0.12, null, 0.11); }
    else if (kind === 'crateHit') { this.tone(660, 0.18, 'triangle', 0.14); this.tone(990, 0.3, 'triangle', 0.13, null, 0.12); }
    else if (kind === 'crateMiss') this.tone(220, 0.35, 'sine', 0.1, 140);
    else if (kind === 'drop') this.tone(1400, 0.7, 'sine', 0.05, 420);
    else if (kind === 'touchdown') this.thump(0.22);
    else if (kind === 'crash') { this.thump(0.55); this.tone(90, 0.7, 'sawtooth', 0.16, 40); }
    else if (kind === 'takeoff') { this.tone(523, 0.16, 'triangle', 0.08); this.tone(784, 0.24, 'triangle', 0.08, null, 0.1); }
    else if (kind === 'flaps') this.tone(340, 0.12, 'square', 0.05, 260);
    else if (kind === 'win') [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.4, 'triangle', 0.12, null, i * 0.14));
    else if (kind === 'lose') [392, 330, 262].forEach((f, i) => this.tone(f, 0.5, 'triangle', 0.11, null, i * 0.2));
    else if (kind === 'click') this.tone(720, 0.07, 'square', 0.045);
    else if (kind === 'warn') this.tone(1175, 0.12, 'square', 0.05);
  }
}
