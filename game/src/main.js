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

function grabCanvas() {
  const surface = document.getElementById('pitch-canvas');
  if (!surface) return null;
  const g = surface.getContext('2d');
  if (!g) return null;
  surface.width = STAGE_WIDTH;
  surface.height = STAGE_HEIGHT;
  return { surface, g };
}

// Screenshot mode: one deterministic render through the live engine, then stop.
function renderOneShotFrame(g, match, shot) {
  const animTime = applyShotScenario(match, shot);
  renderStadiumScene(g, match, animTime);
  renderHudOverlay(g, match);
  window.__FLOODLIGHT_SHOT_READY = true;
}

function runLiveLoop(g, match, pad, sound) {
  let previous = performance.now();
  let leftover = 0;
  let animTime = 0;
  const step = MATCH.fixedDt;

  function frame(now) {
    const elapsed = Math.min(0.05, Math.max(0, (now - previous) / 1000));
    previous = now;
    leftover += elapsed;
    animTime += elapsed;

    // Fixed 60 Hz simulation steps, decoupled from the display rate.
    for (; leftover >= step; leftover -= step) {
      pad.update(step);
      const actions = pad.consumeFrameActions();
      advanceMatch(match, actions, step, sound);
    }

    renderStadiumScene(g, match, animTime);
    renderHudOverlay(g, match);
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

export function bootstrapMatch() {
  const found = grabCanvas();
  if (!found) return;
  const { surface, g } = found;

  const query = new URLSearchParams(window.location.search);
  const seed = query.get('seed') ?? '17';
  const shot = query.get('shot');

  const sound = createStadiumAudio();
  const match = newMatchState(seed);
  const pad = createInputController(surface, () => sound.unlock());

  if (shot) {
    renderOneShotFrame(g, match, shot);
    return;
  }
  runLiveLoop(g, match, pad, sound);
}

bootstrapMatch();
