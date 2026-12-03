// Keyboard and mouse state for AZURA BAY 3D. The game reads plain flags
// from here (down, pressed, mouse position in canvas pixels) so the update
// code never touches DOM events directly. The canvas is a fixed 1280x720,
// so mouse pixels convert to clip space with a plain scale.

export function createInput(canvas) {
  const input = {
    down: Object.create(null),
    pressed: Object.create(null),
    mouseX: canvas.width / 2,
    mouseY: canvas.height / 2,
    mouseDown: false,
    mousePressed: false,
    anyKey: false,
  };

  function toCanvas(e) {
    const r = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * canvas.width,
      y: ((e.clientY - r.top) / r.height) * canvas.height,
    };
  }

  window.addEventListener('keydown', (e) => {
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (!input.down[k]) input.pressed[k] = true;
    input.down[k] = true;
    input.anyKey = true;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
      e.preventDefault();
    }
  });

  window.addEventListener('keyup', (e) => {
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    input.down[k] = false;
  });

  canvas.addEventListener('mousemove', (e) => {
    const p = toCanvas(e);
    input.mouseX = p.x;
    input.mouseY = p.y;
  });

  canvas.addEventListener('mousedown', (e) => {
    const p = toCanvas(e);
    input.mouseX = p.x;
    input.mouseY = p.y;
    if (!input.mouseDown) input.mousePressed = true;
    input.mouseDown = true;
  });

  window.addEventListener('mouseup', () => {
    input.mouseDown = false;
  });

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  return input;
}

// Call once per frame, after the update has read the pressed flags.
export function endFrame(input) {
  input.pressed = Object.create(null);
  input.mousePressed = false;
  input.anyKey = false;
}

// WASD + arrows as a normalised 2D move vector, in world axes (x right,
// y down the map — the same axes the 2D build used, so on foot the player
// walks toward the top of the screen when W is held and the camera sits
// behind him).
export function moveVector(input) {
  let x = 0;
  let y = 0;
  if (input.down.a || input.down.ArrowLeft) x -= 1;
  if (input.down.d || input.down.ArrowRight) x += 1;
  if (input.down.w || input.down.ArrowUp) y -= 1;
  if (input.down.s || input.down.ArrowDown) y += 1;
  if (x !== 0 && y !== 0) {
    const inv = 1 / Math.sqrt(2);
    x *= inv;
    y *= inv;
  }
  return { x, y };
}

export function isDown(input, ...keys) {
  return keys.some((k) => input.down[k]);
}

export function wasPressed(input, ...keys) {
  return keys.some((k) => input.pressed[k]);
}

// Mouse position in clip space (-1..1), for the aim raycast.
export function mouseNdc(input, canvas) {
  return {
    x: (input.mouseX / canvas.width) * 2 - 1,
    y: -((input.mouseY / canvas.height) * 2 - 1),
  };
}
