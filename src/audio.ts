// Lightweight Web Audio synth for kid-friendly SFX, chill city-pop/synthwave loop,
// soft rain ambience, and gentle drift tire hiss (zero external audio files).

const CHORDS = [
  [261.63, 329.63, 392.00, 493.88], // Cmaj7
  [220.00, 261.63, 329.63, 392.00], // Am7
  [174.61, 220.00, 261.63, 329.63], // Fmaj7
  [196.00, 246.94, 293.66, 329.63], // G6
];
const BASS = [65.41, 55.00, 43.65, 49.00];
const ARP_PATTERN = [0, 1, 2, 3, 2, 1, 3, 2, 0, 2, 3, 1, 2, 3, 1, 0];

class SoundFX {
  private ctx: AudioContext | null = null;
  private musicMaster: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private driftGain: GainNode | null = null;
  private driftFilter: BiquadFilterNode | null = null;
  private musicEnabled = true;
  private timerId: number | null = null;
  private stepIdx = 0;
  private nextNoteTime = 0;
  private lastStepMs = 0;
  private lastBumpMs = 0;

  unlock() {
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
        this.initAmbienceAndMusic();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      this.startMusicScheduler();
    } catch {
      // Headless browsers may block or omit AudioContext cleanly
    }
  }

  private initAmbienceAndMusic() {
    if (!this.ctx) return;
    const ctx = this.ctx;

    // Warm low-pass music bus (dips smoothly in Slow Motion)
    this.musicFilter = ctx.createBiquadFilter();
    this.musicFilter.type = 'lowpass';
    this.musicFilter.frequency.value = 1800;
    this.musicFilter.Q.value = 0.7;
    this.musicMaster = ctx.createGain();
    this.musicMaster.gain.value = this.musicEnabled ? 0.065 : 0;
    this.musicFilter.connect(this.musicMaster);
    this.musicMaster.connect(ctx.destination);

    // 2-second procedural soft noise buffer shared by rain & drift tire hiss
    const bufLen = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = buf;
    rainSrc.loop = true;
    this.rainFilter = ctx.createBiquadFilter();
    this.rainFilter.type = 'bandpass';
    this.rainFilter.frequency.value = 1050;
    this.rainFilter.Q.value = 0.65;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;
    rainSrc.connect(this.rainFilter);
    this.rainFilter.connect(this.rainGain);
    this.rainGain.connect(ctx.destination);
    rainSrc.start();

    const driftSrc = ctx.createBufferSource();
    driftSrc.buffer = buf;
    driftSrc.loop = true;
    this.driftFilter = ctx.createBiquadFilter();
    this.driftFilter.type = 'bandpass';
    this.driftFilter.frequency.value = 1350;
    this.driftFilter.Q.value = 2.6;
    this.driftGain = ctx.createGain();
    this.driftGain.gain.value = 0;
    driftSrc.connect(this.driftFilter);
    this.driftFilter.connect(this.driftGain);
    this.driftGain.connect(ctx.destination);
    driftSrc.start();
  }

  private startMusicScheduler() {
    if (!this.ctx || this.timerId !== null) return;
    this.nextNoteTime = this.ctx.currentTime + 0.08;
    const stepDur = 60 / 104 / 2; // 104 BPM eighth-notes
    this.timerId = window.setInterval(() => {
      if (!this.ctx || !this.musicFilter || !this.musicEnabled || document.hidden) return;
      if (this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      if (this.nextNoteTime < now - 0.5) this.nextNoteTime = now + 0.05;
      while (this.nextNoteTime < now + 0.25) {
        this.scheduleMusicStep(this.stepIdx, this.nextNoteTime, stepDur);
        this.stepIdx = (this.stepIdx + 1) % 64;
        this.nextNoteTime += stepDur;
      }
    }, 120);
  }

  private scheduleMusicStep(step: number, t: number, stepDur: number) {
    if (!this.ctx || !this.musicFilter) return;
    const ctx = this.ctx;
    const bar = Math.floor(step / 16) % CHORDS.length;
    const beat = step % 16;
    const chord = CHORDS[bar];

    // Warm triangle pad chords at bar start
    if (beat === 0) {
      const padDur = stepDur * 15.5;
      for (const freq of chord) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.11, t + 0.35);
        g.gain.setValueAtTime(0.09, t + padDur - 0.5);
        g.gain.exponentialRampToValueAtTime(0.001, t + padDur);
        osc.connect(g);
        g.connect(this.musicFilter);
        osc.start(t);
        osc.stop(t + padDur + 0.05);
      }
    }

    // Mellow sub-bass groove on beats 0, 3, 6, 8, 12
    if (beat === 0 || beat === 3 || beat === 6 || beat === 8 || beat === 12) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(BASS[bar] * (beat === 12 ? 1.5 : 1), t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.36, t + 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 2.2);
      osc.connect(g);
      g.connect(this.musicFilter);
      osc.start(t);
      osc.stop(t + stepDur * 2.3);
    }

    // Gentle pentatonic electric-bell arpeggio
    if (beat % 2 === 0 || beat === 7 || beat === 15) {
      const noteFreq = chord[ARP_PATTERN[beat]] * 2;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(noteFreq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.10, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 1.9);
      osc.connect(g);
      g.connect(this.musicFilter);
      osc.start(t);
      osc.stop(t + stepDur * 2.0);
    }
  }

  setMusicEnabled(enabled: boolean) {
    this.musicEnabled = enabled;
    if (this.ctx && this.musicMaster) {
      const now = this.ctx.currentTime;
      this.musicMaster.gain.cancelScheduledValues(now);
      this.musicMaster.gain.setTargetAtTime(enabled ? 0.065 : 0, now, 0.08);
    }
  }

  isMusicEnabled(): boolean {
    return this.musicEnabled;
  }

  updateAmbience(
    raining: boolean,
    driftAmount: number,
    speedRatio: number,
    timeScale: number,
    inVehicle: boolean
  ) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const slowFactor = Math.max(0.35, Math.min(1.0, timeScale));

    if (this.musicFilter) {
      const cutoff = 780 + 1020 * ((slowFactor - 0.35) / 0.65);
      this.musicFilter.frequency.setTargetAtTime(cutoff, now, 0.1);
    }

    if (this.rainGain && this.rainFilter) {
      this.rainGain.gain.setTargetAtTime(raining ? 0.024 : 0, now, 0.15);
      this.rainFilter.frequency.setTargetAtTime(620 + 430 * slowFactor, now, 0.12);
    }

    if (this.driftGain && this.driftFilter) {
      const activeDrift = inVehicle && driftAmount > 0.16 && speedRatio > 0.2;
      const target = activeDrift ? Math.min(0.032, driftAmount * 0.032) : 0;
      this.driftGain.gain.setTargetAtTime(target, now, 0.06);
      this.driftFilter.frequency.setTargetAtTime(860 + 520 * slowFactor + speedRatio * 240, now, 0.08);
    }
  }

  private beep(freqStart: number, freqEnd: number, duration: number, type: OscillatorType = 'sine', gainVal = 0.12, delay = 0) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  jump() {
    this.beep(260, 560, 0.16, 'triangle', 0.12);
  }

  enterVehicle() {
    this.beep(330, 495, 0.11, 'triangle', 0.12, 0);
    this.beep(495, 660, 0.12, 'triangle', 0.12, 0.08);
  }

  exitVehicle() {
    this.beep(520, 310, 0.13, 'triangle', 0.11);
  }

  star() {
    this.beep(587, 880, 0.12, 'sine', 0.14, 0);
    this.beep(880, 1175, 0.2, 'sine', 0.14, 0.09);
  }

  horn(isMotorbike = false) {
    if (isMotorbike) {
      this.beep(640, 620, 0.14, 'square', 0.07, 0);
      this.beep(640, 620, 0.14, 'square', 0.07, 0.17);
    } else {
      this.beep(420, 410, 0.18, 'sawtooth', 0.06, 0);
      this.beep(530, 520, 0.18, 'sawtooth', 0.05, 0);
      this.beep(420, 410, 0.16, 'sawtooth', 0.06, 0.22);
      this.beep(530, 520, 0.16, 'sawtooth', 0.05, 0.22);
    }
  }

  footstep(running = false) {
    const nowMs = performance.now();
    if (nowMs - this.lastStepMs < 140) return;
    this.lastStepMs = nowMs;
    const pitch = running ? 135 + Math.random() * 25 : 98 + Math.random() * 18;
    this.beep(pitch, 48, running ? 0.06 : 0.05, 'sine', running ? 0.042 : 0.026);
  }

  propBump(kind: 'crate' | 'cone' | 'ball' | 'bin' | 'sign', intensity = 0.6) {
    const nowMs = performance.now();
    if (nowMs - this.lastBumpMs < 65) return;
    this.lastBumpMs = nowMs;
    const vol = Math.min(0.14, Math.max(0.03, intensity * 0.11));
    if (kind === 'crate') {
      this.beep(190 + Math.random() * 40, 75, 0.09, 'triangle', vol);
    } else if (kind === 'cone' || kind === 'sign') {
      this.beep(310 + Math.random() * 50, 140, 0.08, 'sine', vol * 0.85);
    } else if (kind === 'ball') {
      this.beep(240 + Math.random() * 30, 410, 0.14, 'sine', vol);
    } else {
      this.beep(280 + Math.random() * 40, 110, 0.13, 'square', vol * 0.45);
    }
  }
}

export const sfx = new SoundFX();
