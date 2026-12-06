// Procedural Web Audio ambience: per-biome music beds plus a dynamic tension layer.
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.lastEntitySound = 0;

    this.master = null;
    this.sfx = null;
    this.musicGain = null;
    this.tensionGain = null;

    this.pendingBiome = 'sea';
    this.currentBiome = null;
    this.musicBus = null;
    this.musicNodes = [];
    this.musicTimers = [];
    this.tensionNodes = [];
    this.noiseBuffer = null;
    this.sonarDelay = null;
    this.tension = 0;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }

    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();

    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(this.ctx.destination);

    this.sfx = this.ctx.createGain();
    this.sfx.gain.value = 0.9;
    this.sfx.connect(this.master);

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.45;
    this.musicGain.connect(this.master);

    this.tensionGain = this.ctx.createGain();
    this.tensionGain.gain.value = 0;
    this.tensionGain.connect(this.master);

    this.noiseBuffer = this.createNoiseBuffer(2.0);
    this.buildTensionLayer();
    this.applyBiome(this.pendingBiome);

    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  setBiome(biome) {
    this.pendingBiome = biome;
    if (!this.ctx) return;
    if (this.currentBiome === biome && this.musicBus) return;
    this.applyBiome(biome);
  }

  setTension(level) {
    this.tension = Math.max(0, Math.min(1, level));
    if (!this.ctx || !this.tensionGain) return;
    this.tensionGain.gain.setTargetAtTime(this.tension * 0.55, this.ctx.currentTime, 0.8);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.9, this.ctx.currentTime, 0.12);
    }
    return this.muted;
  }

  // -------------------------------------------------------------------------
  // Build helpers
  // -------------------------------------------------------------------------
  createNoiseBuffer(seconds) {
    const length = Math.floor(this.ctx.sampleRate * seconds);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  makeOsc(type, freq, gainValue, destination, detune = 0) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    osc.detune.value = detune;
    gain.gain.value = gainValue;
    osc.connect(gain);
    gain.connect(destination);
    osc.start();
    this.musicNodes.push(osc);
    return { osc, gain };
  }

  makeNoise(destination, gainValue, filterType, frequency, q = 1) {
    if (!this.noiseBuffer) return null;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = frequency;
    filter.Q.value = q;

    const gain = this.ctx.createGain();
    gain.gain.value = gainValue;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(destination);
    src.start();
    this.musicNodes.push(src);
    return { src, filter, gain };
  }

  stopMusic() {
    for (const id of this.musicTimers) clearInterval(id);
    this.musicTimers = [];

    if (!this.ctx) {
      this.musicNodes = [];
      this.musicBus = null;
      return;
    }

    const now = this.ctx.currentTime;
    const oldBus = this.musicBus;
    for (const node of this.musicNodes) {
      try {
        if (node.stop) node.stop(now + 0.65);
      } catch (err) {
        // Node may already have stopped.
      }
    }
    this.musicNodes = [];

    if (oldBus) {
      oldBus.gain.cancelScheduledValues(now);
      oldBus.gain.setValueAtTime(Math.max(0.0001, oldBus.gain.value), now);
      oldBus.gain.exponentialRampToValueAtTime(0.0001, now + 0.7);
      setTimeout(() => {
        try { oldBus.disconnect(); } catch (err) { /* already gone */ }
      }, 1600);
    }

    this.musicBus = null;
    this.sonarDelay = null;
  }

  applyBiome(biome) {
    if (!this.ctx) return;
    this.stopMusic();
    this.currentBiome = biome;

    const bus = this.ctx.createGain();
    bus.gain.value = 0.0001;
    bus.connect(this.musicGain);
    this.musicBus = bus;

    const now = this.ctx.currentTime;
    bus.gain.setValueAtTime(0.0001, now);
    bus.gain.exponentialRampToValueAtTime(1, now + 2.2);

    if (biome === 'sea') this.buildSea(bus);
    else if (biome === 'jungle') this.buildJungle(bus);
    else this.buildGrunge(bus);
  }

  buildSea(bus) {
    const ctx = this.ctx;

    // Deep filtered synth pad.
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 310;
    padFilter.Q.value = 2.5;
    padFilter.connect(bus);

    for (const freq of [41.2, 55, 82.4]) {
      this.makeOsc('sine', freq, 0.085, padFilter, Math.random() * 8 - 4);
    }

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.055;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 130;
    lfo.connect(lfoGain);
    lfoGain.connect(padFilter.frequency);
    lfo.start();
    this.musicNodes.push(lfo);

    // Low ocean swell drone with a slow gain pulse.
    const drone = this.makeOsc('sine', 34, 0.06, bus);
    const swellLfo = ctx.createOscillator();
    swellLfo.type = 'sine';
    swellLfo.frequency.value = 0.085;
    const swellGain = ctx.createGain();
    swellGain.gain.value = 0.035;
    swellLfo.connect(swellGain);
    swellGain.connect(drone.gain.gain);
    swellLfo.start();
    this.musicNodes.push(swellLfo);

    // Sonar pings with a feedback echo.
    const delay = ctx.createDelay(1.0);
    delay.delayTime.value = 0.46;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.32;
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(bus);
    this.sonarDelay = delay;
    this.musicTimers.push(setInterval(() => this.playSonar(), 7200));

    // Filtered noise wash.
    this.makeNoise(bus, 0.024, 'lowpass', 430, 0.7);
  }

  playSonar() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(460, now + 0.7);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.04, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);
    osc.connect(gain);
    gain.connect(this.sonarDelay || this.musicBus);
    osc.start(now);
    osc.stop(now + 1.05);
  }

  buildJungle(bus) {
    const ctx = this.ctx;

    // Wind / insect texture.
    this.makeNoise(bus, 0.032, 'bandpass', 1500, 1.3);
    const wind = this.makeNoise(bus, 0.014, 'bandpass', 620, 0.8);
    if (wind) {
      const windLfo = ctx.createOscillator();
      windLfo.type = 'sine';
      windLfo.frequency.value = 0.07;
      const windGain = ctx.createGain();
      windGain.gain.value = 240;
      windLfo.connect(windGain);
      windGain.connect(wind.filter.frequency);
      windLfo.start();
      this.musicNodes.push(windLfo);
    }

    // Tense low bass pulse bed.
    const bass = this.makeOsc('sine', 55, 0.045, bus);
    const bassLfo = ctx.createOscillator();
    bassLfo.type = 'sine';
    bassLfo.frequency.value = 0.09;
    const bassGain = ctx.createGain();
    bassGain.gain.value = 0.025;
    bassLfo.connect(bassGain);
    bassGain.connect(bass.gain.gain);
    bassLfo.start();
    this.musicNodes.push(bassLfo);

    // Eerie pentatonic woodwind notes.
    const notes = [146.83, 174.61, 196.0, 220.0, 261.63, 293.66, 349.23, 392.0];
    this.musicTimers.push(setInterval(() => {
      if (!this.ctx || this.muted) return;
      const freq = notes[Math.floor(Math.random() * notes.length)];
      this.playPluck(freq, 0.055, bus);
      if (Math.random() < 0.3) {
        setTimeout(() => this.playPluck(freq * 1.5, 0.03, bus), 280);
      }
    }, 2100));

    this.musicTimers.push(setInterval(() => this.playBassPulse(55, bus, 0.1), 4200));
  }

  playPluck(freq, volume, destination) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.15);
    osc.connect(gain);
    gain.connect(destination);
    osc.start(now);
    osc.stop(now + 1.25);
  }

  playBassPulse(freq, destination, volume) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.7, now + 0.8);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.4);
    osc.connect(gain);
    gain.connect(destination);
    osc.start(now);
    osc.stop(now + 1.5);
  }

  buildGrunge(bus) {
    const ctx = this.ctx;

    // Industrial dark-ambient drone.
    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = 230;
    droneFilter.Q.value = 3;
    droneFilter.connect(bus);
    this.makeOsc('sawtooth', 41.2, 0.05, droneFilter, -6);
    this.makeOsc('sawtooth', 61.7, 0.032, droneFilter, 7);
    this.makeOsc('sine', 82.4, 0.025, droneFilter);

    const filterLfo = ctx.createOscillator();
    filterLfo.type = 'sine';
    filterLfo.frequency.value = 0.04;
    const filterGain = ctx.createGain();
    filterGain.gain.value = 80;
    filterLfo.connect(filterGain);
    filterGain.connect(droneFilter.frequency);
    filterLfo.start();
    this.musicNodes.push(filterLfo);

    // Metallic echoes.
    const echoDelay = ctx.createDelay(1.5);
    echoDelay.delayTime.value = 0.62;
    const echoFeedback = ctx.createGain();
    echoFeedback.gain.value = 0.38;
    echoDelay.connect(echoFeedback);
    echoFeedback.connect(echoDelay);
    echoDelay.connect(bus);
    this.musicTimers.push(setInterval(() => this.playMetalEcho(echoDelay), 5200));

    // Heartbeat sub-bass.
    this.musicTimers.push(setInterval(() => this.playHeartbeat(bus), 1150));

    // Overlapping distant Siren broadcasts drifting through the fog.
    this.musicTimers.push(setInterval(() => {
      this.playSirenBroadcast(bus);
      if (Math.random() < 0.55) {
        setTimeout(() => this.playSirenBroadcast(bus), 800 + Math.random() * 1200);
      }
    }, 7600));
  }

  playSirenBroadcast(destination) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const base = 280 + Math.random() * 220;

    const panner = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    const out = panner || destination;
    if (panner) {
      panner.pan.value = Math.random() * 1.6 - 0.8;
      panner.connect(destination);
    }

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.linearRampToValueAtTime(base * 1.45, now + 0.9);
    osc.frequency.linearRampToValueAtTime(base * 0.85, now + 2.2);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.018, now + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.4);

    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 2.5);

    if (panner) {
      setTimeout(() => {
        try { panner.disconnect(); } catch (err) { /* already gone */ }
      }, 2800);
    }
  }

  playMetalEcho(destination) {
    if (!this.ctx || this.muted || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 700 + Math.random() * 900;
    filter.Q.value = 6;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.045, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(destination);
    src.start(now);
    src.stop(now + 0.35);
  }

  playHeartbeat(destination) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const thump = (offset, volume) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(52, now + offset);
      osc.frequency.exponentialRampToValueAtTime(34, now + offset + 0.22);
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(volume, now + offset + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.34);
      osc.connect(gain);
      gain.connect(destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.4);
    };
    thump(0, 0.075);
    thump(0.18, 0.045);
  }

  // Dissonant strings/pulse that fades in with danger proximity.
  buildTensionLayer() {
    const ctx = this.ctx;
    const bus = ctx.createGain();
    bus.gain.value = 0.65;

    const tremolo = ctx.createGain();
    tremolo.gain.value = 0.6;
    bus.connect(tremolo);
    tremolo.connect(this.tensionGain);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1150;
    filter.Q.value = 4;
    filter.connect(bus);

    for (const freq of [196, 207.65, 233.08]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = freq;
      osc.detune.value = Math.random() * 10 - 5;
      const gain = ctx.createGain();
      gain.gain.value = 0.017;
      osc.connect(gain);
      gain.connect(filter);
      osc.start();
      this.tensionNodes.push(osc);
    }

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 4.2;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.28;
    lfo.connect(lfoGain);
    lfoGain.connect(tremolo.gain);
    lfo.start();
    this.tensionNodes.push(lfo);
  }

  // -------------------------------------------------------------------------
  // One-shot SFX
  // -------------------------------------------------------------------------
  playBlockSound(isPlace = false) {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = isPlace ? 'triangle' : 'sawtooth';
    osc.frequency.setValueAtTime(isPlace ? 220 : 130, now);
    osc.frequency.exponentialRampToValueAtTime(isPlace ? 340 : 55, now + 0.09);

    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    osc.connect(gain);
    gain.connect(this.sfx || this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  playEntityProximity(biome, distance) {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastEntitySound < 3.2) return;
    this.lastEntitySound = now;

    const vol = Math.max(0.05, Math.min(0.35, 1 - distance / 45));
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    if (biome === 'sea') {
      // Deep-sea "Bloop" rising frequency roar.
      osc.type = 'sine';
      osc.frequency.setValueAtTime(38, now);
      osc.frequency.exponentialRampToValueAtTime(145, now + 1.1);
      osc.frequency.exponentialRampToValueAtTime(32, now + 1.8);
      gain.gain.setValueAtTime(vol * 1.3, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.8);
      osc.connect(gain);
      gain.connect(this.sfx || this.ctx.destination);
      osc.start(now);
      osc.stop(now + 1.8);
    } else if (biome === 'grunge') {
      // Siren Head dual-tone emergency wail.
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.linearRampToValueAtTime(680, now + 0.9);
      osc.frequency.linearRampToValueAtTime(390, now + 2.0);
      gain.gain.setValueAtTime(vol * 0.7, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 2.0);
      osc.connect(gain);
      gain.connect(this.sfx || this.ctx.destination);
      osc.start(now);
      osc.stop(now + 2.0);
    } else {
      // Catnip / Cartoon Cat distorted warble.
      osc.type = 'square';
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.setValueAtTime(370, now + 0.25);
      osc.frequency.setValueAtTime(210, now + 0.5);
      gain.gain.setValueAtTime(vol * 0.45, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
      osc.connect(gain);
      gain.connect(this.sfx || this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.85);
    }
  }
}
