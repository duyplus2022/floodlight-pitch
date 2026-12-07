// Floodlight Pitch entry point: surface setup, a fixed-timestep loop, and the
// deterministic screenshot path (?shot=cover|pass|goal|fulltime renders one
// frozen frame through the live engine and flags it ready for capture).

import { createStadiumAudio } from './audio.js';
import { STAGE_HEIGHT, STAGE_WIDTH, MATCH } from './config.js';
import { renderHudOverlay } from './hud-render.js';
import { createInputController } from './input.js';
import { newMatchState, advanceMatch } from './match-engine.js';
import { applyShotScenario } from './shots.js';
import { renderStadiumScene } from './stadium-render.js';

function setupCanvas() {
  const canvas = document.getElementById('pitch-canvas');
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  canvas.width = STAGE_WIDTH;
  canvas.height = STAGE_HEIGHT;
  return { canvas, ctx };
}

// Screenshot mode: one deterministic render through the live engine, then stop.
function renderShotFrame(ctx, m, shotName) {
  const clock = applyShotScenario(m, shotName);
  renderStadiumScene(ctx, m, clock);
  renderHudOverlay(ctx, m);
  window.__FLOODLIGHT_SHOT_READY = true;
}

function startLiveLoop(ctx, m, controls, audio) {
  let last = performance.now();
  let acc = 0;
  let clock = 0;
  const dt = MATCH.fixedDt;

  function frame(now) {
    const gap = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    acc += gap;
    clock += gap;

    // Fixed 60 Hz simulation steps, decoupled from the display rate.
    while (acc >= dt) {
      acc -= dt;
      controls.update(dt);
      const actions = controls.consumeFrameActions();
      advanceMatch(m, actions, dt, audio);
    }

    renderStadiumScene(ctx, m, clock);
    renderHudOverlay(ctx, m);
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

export function bootstrapMatch() {
  const got = setupCanvas();
  if (!got) return;
  const { canvas, ctx } = got;

  const params = new URLSearchParams(window.location.search);
  const seedText = params.get('seed') ?? '17';
  const shotName = params.get('shot');

  const audio = createStadiumAudio();
  const m = newMatchState(seedText);
  const controls = createInputController(canvas, () => audio.unlock());

  if (shotName) {
    renderShotFrame(ctx, m, shotName);
    return;
  }
  startLiveLoop(ctx, m, controls, audio);
}

bootstrapMatch();
