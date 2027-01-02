export interface InputState {
  joyX: number; // -1 (left) .. +1 (right)
  joyY: number; // -1 (up/forward) .. +1 (down/backward)
  running: boolean;
  jumpPressed: boolean; // edge-triggered
  gas: boolean;
  brake: boolean;
  drift: boolean;
  enterPressed: boolean; // edge-triggered
  hornPressed: boolean; // edge-triggered
  cameraTogglePressed: boolean;
  slowMoPressed: boolean;
  lookX: number; // pixels dragged on the right side since the last poll
  lookY: number;
  resetPressed: boolean;
}

export class GameControls {
  private keys = new Set<string>();
  private touchJoyX = 0;
  private touchJoyY = 0;
  private joyPointerId: number | null = null;
  private lookX = 0;
  private lookY = 0;
  private touchRunToggle = false;
  private touchGas = false;
  private touchBrake = false;
  private touchDrift = false;

  private pendingJump = false;
  private pendingEnter = false;
  private pendingHorn = false;
  private pendingCamera = false;
  private pendingSlowMo = false;
  private pendingReset = false;

  private joyZone: HTMLElement;
  private lookZone: HTMLElement;
  private joyBase: HTMLElement;
  private joyKnob: HTMLElement;
  private btnRun: HTMLButtonElement;
  private btnJump: HTMLButtonElement;
  private btnEnter: HTMLButtonElement;
  private btnGas: HTMLButtonElement;
  private btnBrake: HTMLButtonElement;
  private btnDrift: HTMLButtonElement;
  private btnHorn: HTMLButtonElement;
  private btnCamera: HTMLButtonElement;
  private btnReset: HTMLButtonElement;
  private btnFullscreen: HTMLButtonElement;
  private footGroup: HTMLElement;
  private driveGroup: HTMLElement;
  private btnEnterEmoji: HTMLElement;
  private btnEnterText: HTMLElement;
  private portraitHint: HTMLElement;

  constructor(private onFirstInteract: () => void) {
    this.joyZone = document.getElementById('joystick-zone')!;
    this.lookZone = document.getElementById('look-zone')!;
    this.joyBase = document.getElementById('joystick-base')!;
    this.joyKnob = document.getElementById('joystick-knob')!;
    this.btnRun = document.getElementById('btn-run') as HTMLButtonElement;
    this.btnJump = document.getElementById('btn-jump') as HTMLButtonElement;
    this.btnEnter = document.getElementById('btn-enter') as HTMLButtonElement;
    this.btnGas = document.getElementById('btn-gas') as HTMLButtonElement;
    this.btnBrake = document.getElementById('btn-brake') as HTMLButtonElement;
    this.btnDrift = document.getElementById('btn-drift') as HTMLButtonElement;
    this.btnHorn = document.getElementById('btn-horn') as HTMLButtonElement;
    this.btnCamera = document.getElementById('btn-camera') as HTMLButtonElement;
    this.btnReset = document.getElementById('btn-reset') as HTMLButtonElement;
    this.btnFullscreen = document.getElementById('btn-fullscreen') as HTMLButtonElement;
    this.footGroup = document.getElementById('foot-buttons')!;
    this.driveGroup = document.getElementById('drive-buttons')!;
    this.btnEnterEmoji = document.getElementById('btn-enter-emoji')!;
    this.btnEnterText = document.getElementById('btn-enter-text')!;
    this.portraitHint = document.getElementById('portrait-hint')!;

    this.bindJoystick();
    this.bindLook();
    this.bindButtons();
    this.bindKeyboard();
    this.checkOrientation();
    window.addEventListener('resize', () => this.checkOrientation());
  }

  private checkOrientation() {
    const isNarrowPortrait = window.innerHeight > window.innerWidth && window.innerWidth < 680;
    this.portraitHint.classList.toggle('hidden', !isNarrowPortrait);
  }

  private bindJoystick() {
    const maxRadius = 46;

    const updateStick = (clientX: number, clientY: number) => {
      const rect = this.joyBase.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxRadius) {
        dx = (dx / dist) * maxRadius;
        dy = (dy / dist) * maxRadius;
      }
      this.touchJoyX = dx / maxRadius;
      this.touchJoyY = dy / maxRadius;
      this.joyKnob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    };

    // The stick jumps to wherever the thumb lands on the left side
    const placeStick = (clientX: number, clientY: number) => {
      const zone = this.joyZone.getBoundingClientRect();
      const rest = this.joyBase.getBoundingClientRect();
      const half = rest.width / 2;
      const x = Math.max(zone.left + half, Math.min(zone.right - half, clientX));
      const y = Math.max(zone.top + half, Math.min(zone.bottom - half, clientY));
      const dx = x - (rest.left + half);
      const dy = y - (rest.top + half);
      this.joyBase.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    };

    const resetStick = () => {
      this.joyPointerId = null;
      this.touchJoyX = 0;
      this.touchJoyY = 0;
      this.joyKnob.style.transform = 'translate(0px, 0px)';
      this.joyBase.style.transform = '';
    };

    this.joyZone.addEventListener('pointerdown', (e) => {
      if (this.joyPointerId !== null) return;
      this.onFirstInteract();
      e.preventDefault();
      this.joyPointerId = e.pointerId;
      this.joyZone.setPointerCapture(e.pointerId);
      placeStick(e.clientX, e.clientY);
      updateStick(e.clientX, e.clientY);
    });

    this.joyZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joyPointerId) return;
      e.preventDefault();
      updateStick(e.clientX, e.clientY);
    });

    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== this.joyPointerId) return;
      resetStick();
    };
    this.joyZone.addEventListener('pointerup', onUp);
    this.joyZone.addEventListener('pointercancel', onUp);
  }

  // Dragging the right side of the screen turns the camera
  private bindLook() {
    let pointerId: number | null = null;
    let lastX = 0;
    let lastY = 0;
    this.lookZone.addEventListener('pointerdown', (e) => {
      if (pointerId !== null) return;
      this.onFirstInteract();
      e.preventDefault();
      pointerId = e.pointerId;
      lastX = e.clientX;
      lastY = e.clientY;
      this.lookZone.setPointerCapture(e.pointerId);
    });
    this.lookZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== pointerId) return;
      e.preventDefault();
      this.lookX += e.clientX - lastX;
      this.lookY += e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
    });
    const release = (e: PointerEvent) => {
      if (e.pointerId === pointerId) pointerId = null;
    };
    this.lookZone.addEventListener('pointerup', release);
    this.lookZone.addEventListener('pointercancel', release);
  }

  private bindHoldButton(btn: HTMLButtonElement, onChange: (down: boolean) => void) {
    let activeId: number | null = null;
    btn.addEventListener('pointerdown', (e) => {
      this.onFirstInteract();
      e.preventDefault();
      activeId = e.pointerId;
      btn.setPointerCapture(e.pointerId);
      btn.classList.add('pressed');
      onChange(true);
    });
    const release = (e: PointerEvent) => {
      if (e.pointerId !== activeId) return;
      activeId = null;
      btn.classList.remove('pressed');
      onChange(false);
    };
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
  }

  private bindButtons() {
    this.btnJump.addEventListener('pointerdown', (e) => {
      this.onFirstInteract();
      e.preventDefault();
      this.pendingJump = true;
    });

    this.btnRun.addEventListener('pointerdown', (e) => {
      this.onFirstInteract();
      e.preventDefault();
      this.touchRunToggle = !this.touchRunToggle;
      this.btnRun.classList.toggle('active', this.touchRunToggle);
    });

    this.btnEnter.addEventListener('pointerdown', (e) => {
      this.onFirstInteract();
      e.preventDefault();
      this.pendingEnter = true;
    });

    this.btnHorn.addEventListener('pointerdown', (e) => {
      this.onFirstInteract();
      e.preventDefault();
      this.pendingHorn = true;
    });

    this.bindHoldButton(this.btnGas, (down) => {
      this.touchGas = down;
    });
    this.bindHoldButton(this.btnBrake, (down) => {
      this.touchBrake = down;
    });
    this.bindHoldButton(this.btnDrift, (down) => {
      this.touchDrift = down;
    });

    this.btnCamera.addEventListener('click', () => {
      this.onFirstInteract();
      this.pendingCamera = true;
    });

    this.btnReset.addEventListener('click', () => {
      this.onFirstInteract();
      this.pendingReset = true;
    });

    this.btnFullscreen.addEventListener('click', () => {
      this.onFirstInteract();
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    });
  }

  private bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      this.onFirstInteract();
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      if (!this.keys.has(e.code)) {
        if (e.code === 'Space') this.pendingJump = true;
        if (e.code === 'KeyE' || e.code === 'KeyF') this.pendingEnter = true;
        if (e.code === 'KeyH') this.pendingHorn = true;
        if (e.code === 'KeyC') this.pendingCamera = true;
        if (e.code === 'KeyT') this.pendingSlowMo = true;
        if (e.code === 'KeyR') this.pendingReset = true;
      }
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.touchGas = false;
      this.touchBrake = false;
      this.touchDrift = false;
    });
  }

  setModeUI(opts: {
    inVehicle: boolean;
    nearbyVehicle?: { name: string; emoji: string } | null;
  }) {
    this.footGroup.classList.toggle('hidden', opts.inVehicle);
    this.driveGroup.classList.toggle('hidden', !opts.inVehicle);

    if (opts.inVehicle) {
      this.btnEnter.classList.remove('hidden');
      this.btnEnter.classList.add('exit-mode');
      this.btnEnterEmoji.textContent = '🚶';
      this.btnEnterText.textContent = 'TURUN';
    } else if (opts.nearbyVehicle) {
      this.btnEnter.classList.remove('hidden', 'exit-mode');
      this.btnEnterEmoji.textContent = opts.nearbyVehicle.emoji;
      this.btnEnterText.textContent = `NAIK ${opts.nearbyVehicle.name.toUpperCase()}`;
    } else {
      this.btnEnter.classList.add('hidden');
    }
  }

  poll(): InputState {
    let kx = 0;
    let ky = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kx += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) ky -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) ky += 1;

    const joyX = Math.abs(this.touchJoyX) > 0.05 ? this.touchJoyX : kx;
    const joyY = Math.abs(this.touchJoyY) > 0.05 ? this.touchJoyY : ky;
    const shiftHeld = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const gasHeld = this.touchGas || this.keys.has('KeyW') || this.keys.has('ArrowUp');
    const spaceDrift = this.keys.has('Space') && gasHeld && Math.abs(joyX) > 0.15;

    const state: InputState = {
      joyX: Math.max(-1, Math.min(1, joyX)),
      joyY: Math.max(-1, Math.min(1, joyY)),
      running: this.touchRunToggle || shiftHeld,
      jumpPressed: this.pendingJump,
      gas: gasHeld,
      brake: this.touchBrake || this.keys.has('KeyS') || this.keys.has('ArrowDown') || (this.keys.has('Space') && !spaceDrift),
      drift: this.touchDrift || shiftHeld || spaceDrift,
      enterPressed: this.pendingEnter,
      hornPressed: this.pendingHorn,
      cameraTogglePressed: this.pendingCamera,
      slowMoPressed: this.pendingSlowMo,
      lookX: this.lookX,
      lookY: this.lookY,
      resetPressed: this.pendingReset,
    };

    this.lookX = 0;
    this.lookY = 0;
    this.pendingJump = false;
    this.pendingEnter = false;
    this.pendingHorn = false;
    this.pendingCamera = false;
    this.pendingSlowMo = false;
    this.pendingReset = false;

    return state;
  }
}
