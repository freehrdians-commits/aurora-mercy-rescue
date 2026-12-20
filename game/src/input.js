// Keyboard and mouse for Aurora Mercy. Keys are tracked as a held set;
// one-shot actions (drop, flaps, camera, pause) are queued as flags the
// main loop drains once per frame. Holding the right mouse button steers
// with mouse position; the wheel works the throttle.

export class PilotInput {
  constructor(canvas, onGesture) {
    this.keys = new Set();
    this.mouse = { x: 0.5, y: 0.5, down: false, steer: false };
    this.wheelThrottle = 0;
    this.flags = {};
    this.onGesture = onGesture;
    this.canvas = canvas;

    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (!e.repeat) this.flagFor(e.code);
      this.keys.add(e.code);
      this.onGesture();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.mouse.steer = false; });

    canvas.addEventListener('pointermove', (e) => {
      const rect = canvas.getBoundingClientRect();
      this.mouse.x = (e.clientX - rect.left) / rect.width;
      this.mouse.y = (e.clientY - rect.top) / rect.height;
    });
    canvas.addEventListener('pointerdown', (e) => {
      this.onGesture();
      if (e.button === 2) this.mouse.steer = true;
      this.mouse.down = true;
      this.flags.click = { x: this.mouse.x, y: this.mouse.y };
    });
    window.addEventListener('pointerup', (e) => {
      if (e.button === 2) this.mouse.steer = false;
      this.mouse.down = false;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.wheelThrottle += e.deltaY < 0 ? 0.09 : -0.09;
      this.onGesture();
    }, { passive: false });
  }

  flagFor(code) {
    const map = {
      Space: 'drop', KeyF: 'flapsToggle', KeyC: 'camera', KeyP: 'pause',
      KeyM: 'mute', KeyR: 'restart', Escape: 'escape', Enter: 'confirm',
      Digit1: 'mission1', Digit2: 'mission2', Digit3: 'mission3', Digit4: 'mission4',
      KeyH: 'help',
    };
    if (map[code]) this.flags[map[code]] = true;
  }

  held(...codes) { return codes.some((c) => this.keys.has(c)); }

  // The plain control object sim.js steps with.
  controls() {
    let pitch = 0, roll = 0, rudder = 0, throttleDelta = 0;
    if (this.held('ArrowUp')) pitch -= 1;      // push: nose down
    if (this.held('ArrowDown')) pitch += 1;    // pull: nose up, like a stick
    if (this.held('KeyW')) throttleDelta += 1;
    if (this.held('KeyS')) throttleDelta -= 1;
    if (this.held('ShiftLeft', 'ShiftRight')) throttleDelta += 0.45;
    if (this.held('ControlLeft', 'ControlRight')) throttleDelta -= 0.45;
    if (this.held('ArrowLeft', 'KeyA')) roll -= 1;
    if (this.held('ArrowRight', 'KeyD')) roll += 1;
    if (this.held('KeyQ')) rudder -= 1;
    if (this.held('KeyE')) rudder += 1;
    if (this.mouse.steer) {
      const dead = 0.04;
      const mx = (this.mouse.x - 0.5) * 2;
      const my = (this.mouse.y - 0.5) * 2;
      if (Math.abs(mx) > dead) roll = Math.max(-1, Math.min(1, mx * 1.35));
      if (Math.abs(my) > dead) pitch = Math.max(-1, Math.min(1, -my * 1.2));
    }
    if (this.wheelThrottle !== 0) {
      throttleDelta += Math.max(-1.6, Math.min(1.6, this.wheelThrottle * 6));
      this.wheelThrottle *= 0.55;
      if (Math.abs(this.wheelThrottle) < 0.004) this.wheelThrottle = 0;
    }
    const flags = this.flags;
    this.flags = {};
    return {
      pitch, roll, rudder, throttleDelta,
      brake: this.held('KeyB'),
      drop: !!flags.drop,
      flapsToggle: !!flags.flapsToggle,
      flags,
    };
  }
}
