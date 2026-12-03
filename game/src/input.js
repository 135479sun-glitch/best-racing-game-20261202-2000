// Keyboard + mouse, in one place. The game reads this, never raw events:
// keys held this frame, edges (pressed this frame), and the mouse position.
export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.pressed = new Set(); // edge-triggered: cleared at the end of a frame
    this.mouseX = 640;
    this.mouseY = 360;
    this.mouseMovedAt = -10;
    this.mouseDown = false;
    this.mouseClicked = false; // edge-triggered, cleared at the end of a frame
    this.time = 0;

    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouseDown = false;
    });

    canvas.addEventListener('mousemove', (e) => {
      const rect = canvas.getBoundingClientRect();
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;
      this.mouseX = (e.clientX - rect.left) * scaleX;
      this.mouseY = (e.clientY - rect.top) * scaleY;
      this.mouseMovedAt = this.time;
    });
    canvas.addEventListener('mousedown', (e) => {
      e.preventDefault();
      this.mouseDown = true;
      this.mouseClicked = true;
    });
    window.addEventListener('mouseup', () => {
      this.mouseDown = false;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // Call once per frame, after the game has read the edges.
  endFrame(dt) {
    this.time += dt;
    this.pressed.clear();
    this.mouseClicked = false;
  }

  held(...codes) {
    return codes.some((c) => this.keys.has(c));
  }

  wasPressed(...codes) {
    return codes.some((c) => this.pressed.has(c));
  }

  get up() {
    return this.held('ArrowUp', 'KeyW');
  }
  get down() {
    return this.held('ArrowDown', 'KeyS');
  }
  get left() {
    return this.held('ArrowLeft', 'KeyA');
  }
  get right() {
    return this.held('ArrowRight', 'KeyD');
  }
  get dash() {
    return this.wasPressed('Space') || this.mouseClicked;
  }
  get mouseFresh() {
    return this.time - this.mouseMovedAt < 2;
  }
}
