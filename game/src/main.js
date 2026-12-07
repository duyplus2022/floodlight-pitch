// Floodlight Pitch entry point: canvas setup, fixed-timestep loop, and the
// deterministic screenshot path (?shot=cover|pass|goal|fulltime renders one
// frozen frame through the live engine and flags it ready for capture).

import { createStadiumAudio } from './audio.js';
import { CANVAS_HEIGHT, CANVAS_WIDTH, MATCH_CONFIG } from './config.js';
import { renderHudOverlay } from './hud-render.js';
import { createInputController } from './input.js';
import { createMatchState, stepMatch } from './match-engine.js';
import { applyShotScenario } from './shots.js';
import { renderStadiumScene } from './stadium-render.js';

export function bootstrapMatch() {
  const canvas = document.getElementById('pitch-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;

  const params = new URLSearchParams(window.location.search);
  const seed = params.get('seed') ?? '17';
  const shot = params.get('shot');

  const audio = createStadiumAudio();
  const state = createMatchState(seed);
  const input = createInputController(canvas, () => audio.unlock());

  // Screenshot mode: one deterministic render, then stop.
  if (shot) {
    const animTime = applyShotScenario(state, shot);
    renderStadiumScene(ctx, state, animTime);
    renderHudOverlay(ctx, state);
    window.__FLOODLIGHT_SHOT_READY = true;
    return;
  }

  let lastTs = performance.now();
  let accumulator = 0;
  let animTime = 0;

  function frame(now) {
    const rawDt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
    lastTs = now;
    accumulator += rawDt;
    animTime += rawDt;

    // Fixed 60 Hz simulation steps, decoupled from the display rate.
    while (accumulator >= MATCH_CONFIG.fixedDt) {
      input.update(MATCH_CONFIG.fixedDt);
      const actions = input.consumeFrameActions();
      stepMatch(state, actions, MATCH_CONFIG.fixedDt, audio);
      accumulator -= MATCH_CONFIG.fixedDt;
    }

    renderStadiumScene(ctx, state, animTime);
    renderHudOverlay(ctx, state);
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

bootstrapMatch();
