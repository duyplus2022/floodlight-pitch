// Every control in one place: keyboard plus mouse, the shot-charge timing,
// and the per-frame action packet the match engine reads. Nothing in here
// touches the simulation — keys and clicks only raise flags the engine
// consumes on the next step.

import { STAGE_HEIGHT, STAGE_WIDTH } from './config.js';

// Keys that would scroll the page or move focus if the browser got them.
const BROWSER_STEALERS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab']);

// One-press keys: code -> the queue flag they raise.
const PRESS_MAP = {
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
const MOVE_TABLE = [
  ['KeyA', -1, 0],
  ['ArrowLeft', -1, 0],
  ['KeyD', 1, 0],
  ['ArrowRight', 1, 0],
  ['KeyW', 0, -1],
  ['ArrowUp', 0, -1],
  ['KeyS', 0, 1],
  ['ArrowDown', 0, 1],
];

function freshPending() {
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
  const held = new Set();
  const cursor = {
    x: STAGE_WIDTH * 0.65,
    y: STAGE_HEIGHT * 0.5,
    active: false,
    leftDown: false,
  };

  // Charge state, plus the one-shot queue drained once per frame.
  let winding = false;
  let power = 0;
  let queue = freshPending();

  function toStageCoords(event) {
    const box = canvas.getBoundingClientRect();
    const scaleX = STAGE_WIDTH / Math.max(1, box.width);
    const scaleY = STAGE_HEIGHT / Math.max(1, box.height);
    return {
      x: (event.clientX - box.left) * scaleX,
      y: (event.clientY - box.top) * scaleY,
    };
  }

  function noteGesture() {
    if (typeof onUserGesture === 'function') onUserGesture();
  }

  function armShot(floor) {
    winding = true;
    power = Math.max(power, floor);
  }

  function releaseShot(minimum) {
    queue.shotRelease = Math.max(minimum, Math.min(1, power));
    winding = false;
    power = 0;
  }

  function handleKeyDown(event) {
    const code = event.code;
    if (BROWSER_STEALERS.has(code)) event.preventDefault();
    noteGesture();
    if (held.has(code)) return;
    held.add(code);
    if (code === 'Space') armShot(0.16);
    const flag = PRESS_MAP[code];
    if (flag !== undefined) queue[flag] = true;
  }

  function handleKeyUp(event) {
    if (event.code === 'Space' && winding) releaseShot(0.24);
    held.delete(event.code);
  }

  function handlePointerMove(event) {
    const pt = toStageCoords(event);
    cursor.x = pt.x;
    cursor.y = pt.y;
    cursor.active = true;
  }

  function handlePointerDown(event) {
    noteGesture();
    const pt = toStageCoords(event);
    cursor.x = pt.x;
    cursor.y = pt.y;
    cursor.active = true;
    if (event.button === 0) {
      cursor.leftDown = true;
      winding = true;
      power = 0.18;
      queue.startOrRestart = true;
    } else if (event.button === 2) {
      queue.pass = true;
    }
  }

  function handlePointerUp(event) {
    if (event.button !== 0 || !winding) return;
    cursor.leftDown = false;
    releaseShot(0.26);
  }

  // Losing focus mid-charge (alt-tab, a click outside) drops every held key
  // and cancels the shot, or the player would run on by itself.
  function handleWindowBlur() {
    held.clear();
    winding = false;
    power = 0;
    cursor.leftDown = false;
  }

  function blockContextMenu(event) {
    event.preventDefault();
  }

  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('keyup', handleKeyUp);
  window.addEventListener('blur', handleWindowBlur);
  canvas.addEventListener('pointermove', handlePointerMove);
  canvas.addEventListener('pointerdown', handlePointerDown);
  window.addEventListener('pointerup', handlePointerUp);
  canvas.addEventListener('contextmenu', blockContextMenu);

  function update(dt) {
    if (winding) power = Math.min(1, power + dt * 1.45);
  }

  function movementVector() {
    let mx = 0;
    let my = 0;
    for (let i = 0; i < MOVE_TABLE.length; i++) {
      const [code, dx, dy] = MOVE_TABLE[i];
      if (!held.has(code)) continue;
      mx += dx;
      my += dy;
    }
    const len = Math.hypot(mx, my);
    if (len === 0) return { x: 0, y: 0 };
    return { x: mx / len, y: my / len };
  }

  // One-shot actions are drained here so a single press never fires twice.
  function consumeFrameActions() {
    const packet = {
      move: movementVector(),
      sprint: held.has('ShiftLeft') || held.has('ShiftRight'),
      pressHold: held.has('KeyE') || held.has('KeyP'),
      shotRelease: queue.shotRelease,
      shotCharging: winding,
      shotCharge: power,
      pass: queue.pass,
      lob: queue.lob,
      switchPlayer: queue.switchPlayer,
      cycleTactic: queue.cycleTactic,
      startOrRestart: queue.startOrRestart,
      toggleMute: queue.toggleMute,
      pointer: { x: cursor.x, y: cursor.y, active: cursor.active, leftDown: cursor.leftDown },
    };
    queue = freshPending();
    return packet;
  }

  return { update, consumeFrameActions };
}
