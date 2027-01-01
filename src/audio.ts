// Lightweight Web Audio synth for kid-friendly sound feedback (no external audio files)
class SoundFX {
  private ctx: AudioContext | null = null;

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private beep(freqStart: number, freqEnd: number, duration: number, type: OscillatorType = 'sine', gainVal = 0.12, delay = 0) {
    if (!this.ctx) return;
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
}

export const sfx = new SoundFX();
