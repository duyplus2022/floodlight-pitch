// One place for every control: keyboard + mouse, shot-charge timing, and the
// per-frame action packet the match engine consumes. Nothing here touches the
// simulation directly; keys and clicks only set flags the engine reads.

import { CANVAS_HEIGHT, CANVAS_WIDTH } from './config.js';

export function createInputController(canvas, onUserGesture) {
  const heldKeys = new Set();
  const pointer = {
    x: CANVAS_WIDTH * 0.65,
    y: CANVAS_HEIGHT * 0.5,
    active: false,
    leftDown: false,
  };

  let charging = false;
  let charge = 0;
  let shotQueued = null;
  let passQueued = false;
  let lobQueued = false;
  let switchQueued = false;
  let tacticQueued = false;
  let startQueued = false;
  let muteQueued = false;

  function canvasPoint(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * (CANVAS_WIDTH / Math.max(1, rect.width)),
      y: (event.clientY - rect.top) * (CANVAS_HEIGHT / Math.max(1, rect.height)),
    };
  }

  function onKeyDown(event) {
    const code = event.code;
    if (code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight' || code === 'Space' || code === 'Tab') {
      event.preventDefault();
    }
    if (typeof onUserGesture === 'function') onUserGesture();
    if (!heldKeys.has(code)) {
      if (code === 'Space') {
        charging = true;
        charge = Math.max(charge, 0.16);
      }
      if (code === 'KeyJ' || code === 'KeyX') passQueued = true;
      if (code === 'KeyK' || code === 'KeyC') lobQueued = true;
      if (code === 'KeyQ') switchQueued = true;
      if (code === 'KeyF' || code === 'Tab') tacticQueued = true;
      if (code === 'Enter' || code === 'KeyR') startQueued = true;
      if (code === 'KeyM') muteQueued = true;
    }
    heldKeys.add(code);
  }

  function onKeyUp(event) {
    if (event.code === 'Space' && charging) {
      shotQueued = Math.max(0.24, Math.min(1, charge));
      charging = false;
      charge = 0;
    }
    heldKeys.delete(event.code);
  }

  function onPointerMove(event) {
    const pt = canvasPoint(event);
    pointer.x = pt.x;
    pointer.y = pt.y;
    pointer.active = true;
  }

  function onPointerDown(event) {
    if (typeof onUserGesture === 'function') onUserGesture();
    const pt = canvasPoint(event);
    pointer.x = pt.x;
    pointer.y = pt.y;
    pointer.active = true;
    if (event.button === 0) {
      pointer.leftDown = true;
      charging = true;
      charge = 0.18;
      startQueued = true;
    } else if (event.button === 2) {
      passQueued = true;
    }
  }

  function onPointerUp(event) {
    if (event.button === 0 && charging) {
      pointer.leftDown = false;
      shotQueued = Math.max(0.26, Math.min(1, charge));
      charging = false;
      charge = 0;
    }
  }

  function onContextMenu(event) {
    event.preventDefault();
  }

  // If the window loses focus mid-charge (alt-tab, click outside), drop every
  // held key and cancel the shot: otherwise the player runs on by itself.
  function onWindowBlur() {
    heldKeys.clear();
    if (charging) {
      charging = false;
      charge = 0;
    }
    pointer.leftDown = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onWindowBlur);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('contextmenu', onContextMenu);

  function update(dt) {
    if (charging) charge = Math.min(1, charge + dt * 1.45);
  }

  function readMoveVector() {
    let mx = 0;
    let my = 0;
    if (heldKeys.has('KeyA') || heldKeys.has('ArrowLeft')) mx -= 1;
    if (heldKeys.has('KeyD') || heldKeys.has('ArrowRight')) mx += 1;
    if (heldKeys.has('KeyW') || heldKeys.has('ArrowUp')) my -= 1;
    if (heldKeys.has('KeyS') || heldKeys.has('ArrowDown')) my += 1;
    const len = Math.hypot(mx, my);
    return len > 0 ? { x: mx / len, y: my / len } : { x: 0, y: 0 };
  }

  // One-shot actions are consumed here so a single press never fires twice.
  function consumeFrameActions() {
    const actions = {
      move: readMoveVector(),
      sprint: heldKeys.has('ShiftLeft') || heldKeys.has('ShiftRight'),
      pressHold: heldKeys.has('KeyE') || heldKeys.has('KeyP'),
      shotRelease: shotQueued,
      shotCharging: charging,
      shotCharge: charge,
      pass: passQueued,
      lob: lobQueued,
      switchPlayer: switchQueued,
      cycleTactic: tacticQueued,
      startOrRestart: startQueued,
      toggleMute: muteQueued,
      pointer: { x: pointer.x, y: pointer.y, active: pointer.active, leftDown: pointer.leftDown },
    };
    shotQueued = null;
    passQueued = false;
    lobQueued = false;
    switchQueued = false;
    tacticQueued = false;
    startQueued = false;
    muteQueued = false;
    return actions;
  }

  return { update, consumeFrameActions };
}
