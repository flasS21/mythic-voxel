export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.lastEntitySound = 0;
  }

  init() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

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
    gain.connect(this.ctx.destination);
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
      // Deep-sea "The Bloop" rising frequency roar
      osc.type = 'sine';
      osc.frequency.setValueAtTime(38, now);
      osc.frequency.exponentialRampToValueAtTime(145, now + 1.1);
      osc.frequency.exponentialRampToValueAtTime(32, now + 1.8);
      gain.gain.setValueAtTime(vol * 1.3, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.8);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 1.8);
    } else if (biome === 'grunge') {
      // Siren Head wailing dual-tone emergency siren
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.linearRampToValueAtTime(680, now + 0.9);
      osc.frequency.linearRampToValueAtTime(390, now + 2.0);
      gain.gain.setValueAtTime(vol * 0.7, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 2.0);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 2.0);
    } else {
      // Catnip / Cartoon Cat distorted warble
      osc.type = 'square';
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.setValueAtTime(370, now + 0.25);
      osc.frequency.setValueAtTime(210, now + 0.5);
      gain.gain.setValueAtTime(vol * 0.45, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.85);
    }
  }
}