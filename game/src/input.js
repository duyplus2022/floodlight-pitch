// All controls in one place: keyboard plus mouse, the shot-charge timing,
// and the per-frame action packet the match engine reads. Nothing here
// touches the simulation itself — keys and clicks only raise flags that
// the engine consumes on the next step.

import { STAGE_HEIGHT, STAGE_WIDTH } from './config.js';

// Keys that would scroll the page or move focus if the browser got them.
const BLOCKED_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab']);

// One-press keys: code -> the queue flag they raise.
const PRESS_ACTIONS = {
  KeyJ: 'pass',
  KeyX: 'pass',
  KeyK: 'lob',
  KeyC: 'lob',
  KeyQ: 'switchPlayer',
  KeyF: 'cycleTactic',
  Tab: 'cycleTactic',
  Enter: 'startOrRestart',
  KeyR: 'startOrRestart',
  KeyM: 'toggleMute',
};

// Movement keys in scan order: [code, dx, dy].
const MOVE_CODES = [
  ['KeyA', -1, 0],
  ['ArrowLeft', -1, 0],
  ['KeyD', 1, 0],
  ['ArrowRight', 1, 0],
  ['KeyW', 0, -1],
  ['ArrowUp', 0, -1],
  ['KeyS', 0, 1],
  ['ArrowDown', 0, 1],
];

function newQueue() {
  return {
    shotRelease: null,
    pass: false,
    lob: false,
    switchPlayer: false,
    cycleTactic: false,
    startOrRestart: false,
    toggleMute: false,
  };
}

export function createInputController(canvas, onUserGesture) {
  const down = new Set();
  const mouse = {
    x: STAGE_WIDTH * 0.65,
    y: STAGE_HEIGHT * 0.5,
    active: false,
    leftDown: false,
  };

  // Charge state, plus the one-shot queue drained once per frame.
  let winding = false;
  let power = 0;
  let todo = newQueue();

  function toStage(event) {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    const x = (event.clientX - rect.left) * (STAGE_WIDTH / w);
    const y = (event.clientY - rect.top) * (STAGE_HEIGHT / h);
    return { x, y };
  }

  function poke() {
    if (typeof onUserGesture === 'function') onUserGesture();
  }

  function beginCharge(floor) {
    winding = true;
    if (power < floor) power = floor;
  }

  function fireCharge(minimum) {
    let released = power;
    if (released < minimum) released = minimum;
    if (released > 1) released = 1;
    todo.shotRelease = released;
    winding = false;
    power = 0;
  }

  function pressKey(event) {
    const key = event.code;
    if (BLOCKED_KEYS.has(key)) event.preventDefault();
    poke();
    if (down.has(key)) return;
    down.add(key);
    if (key === 'Space') beginCharge(0.16);
    const raised = PRESS_ACTIONS[key];
    if (raised !== undefined) todo[raised] = true;
  }

  function releaseKey(event) {
    if (event.code === 'Space' && winding) fireCharge(0.24);
    down.delete(event.code);
  }

  function movePointer(event) {
    const p = toStage(event);
    mouse.x = p.x;
    mouse.y = p.y;
    mouse.active = true;
  }

  function downPointer(event) {
    poke();
    const p = toStage(event);
    mouse.x = p.x;
    mouse.y = p.y;
    mouse.active = true;
    if (event.button === 0) {
      mouse.leftDown = true;
      winding = true;
      power = 0.18;
      todo.startOrRestart = true;
    } else if (event.button === 2) {
      todo.pass = true;
    }
  }

  function upPointer(event) {
    if (event.button !== 0 || !winding) return;
    mouse.leftDown = false;
    fireCharge(0.26);
  }

  // Losing focus mid-charge (alt-tab, a click outside) drops every held key
  // and cancels the shot, or the player would run on by itself.
  function blurWindow() {
    down.clear();
    winding = false;
    power = 0;
    mouse.leftDown = false;
  }

  function stopMenu(event) {
    event.preventDefault();
  }

  window.addEventListener('keydown', pressKey);
  window.addEventListener('keyup', releaseKey);
  window.addEventListener('blur', blurWindow);
  canvas.addEventListener('pointermove', movePointer);
  canvas.addEventListener('pointerdown', downPointer);
  window.addEventListener('pointerup', upPointer);
  canvas.addEventListener('contextmenu', stopMenu);

  function update(dt) {
    if (winding) {
      power += dt * 1.45;
      if (power > 1) power = 1;
    }
  }

  function moveVec() {
    let x = 0;
    let y = 0;
    for (const [code, dx, dy] of MOVE_CODES) {
      if (!down.has(code)) continue;
      x += dx;
      y += dy;
    }
    const n = Math.hypot(x, y);
    if (n === 0) return { x: 0, y: 0 };
    return { x: x / n, y: y / n };
  }

  // One-shot actions are drained here so a single press never fires twice.
  function takeFrame() {
    const frame = {
      move: moveVec(),
      sprint: down.has('ShiftLeft') || down.has('ShiftRight'),
      pressHold: down.has('KeyE') || down.has('KeyP'),
      shotRelease: todo.shotRelease,
      shotCharging: winding,
      shotCharge: power,
      pass: todo.pass,
      lob: todo.lob,
      switchPlayer: todo.switchPlayer,
      cycleTactic: todo.cycleTactic,
      startOrRestart: todo.startOrRestart,
      toggleMute: todo.toggleMute,
      pointer: {
        x: mouse.x,
        y: mouse.y,
        active: mouse.active,
        leftDown: mouse.leftDown,
      },
    };
    todo = newQueue();
    return frame;
  }

  return { update, consumeFrameActions: takeFrame };
}
