// Keeps the game fluent by drawing fewer pixels when the device falls behind, and brings the
// sharpness back when there is room. The city itself stays complete.

const STEP = 0.1;
const MIN = 0.6;
const WINDOW = 1.5; // seconds per measurement
const SLOW = 42; // fps
const FAST = 56;

export class AutoSharpness {
  scale = 1;
  enabled = true;
  private time = 0;
  private frames = 0;
  private good = 0;
  private patience = 4; // good windows needed before trying a sharper picture
  private justRaised = false;
  private fpsAtFull = 0;
  private rest = 0;

  constructor(private apply: (scale: number) => void) {}

  // `dt` is the real time between two frames
  update(dt: number) {
    if (!this.enabled || dt > 0.5) return; // tab was hidden
    this.time += dt;
    this.frames++;
    if (this.time < WINDOW) return;
    const fps = this.frames / this.time;
    this.time = 0;
    this.frames = 0;
    if (this.rest > 0) {
      this.rest--;
      return;
    }
    if (fps < SLOW) {
      this.good = 0;
      if (this.justRaised) this.patience = Math.min(40, this.patience * 2);
      this.justRaised = false;
      if (this.scale === 1) this.fpsAtFull = fps;
      if (this.scale > MIN) this.set(this.scale - STEP);
      else if (fps < this.fpsAtFull * 1.08) {
        // Fewer pixels did not help (battery saver, slow processor), so at least stay sharp
        this.set(1);
        this.rest = 40;
      }
    } else if (fps > FAST) {
      this.justRaised = false;
      if (this.scale < 1 && ++this.good >= this.patience) {
        this.good = 0;
        this.justRaised = true;
        this.set(this.scale + STEP);
      }
    } else this.good = 0;
  }

  get exhausted(): boolean {
    return !this.enabled || this.scale <= MIN || this.rest > 0;
  }

  set(scale: number) {
    this.scale = Math.round(Math.min(1, Math.max(MIN, scale)) * 100) / 100;
    this.apply(this.scale);
  }
}
