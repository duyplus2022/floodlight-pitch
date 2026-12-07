// Procedural Web Audio: no sound files, no network. A looping filtered-noise
// crowd bed sits under the match; kicks, whistles, post clangs and goal roars
// are synthesized on the spot. The context only starts after a user gesture.

export function createStadiumAudio() {
  let ctx = null;
  let muted = false;
  let crowdGain = null;
  let crowdFilter = null;

  function ensureContext() {
    if (muted) return null;
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    }
    const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      ctx = new AudioCtx();
      startCrowdBed(ctx);
      return ctx;
    } catch {
      return null;
    }
  }

  // Brown-ish noise through a bandpass: the room tone of a full stadium.
  function startCrowdBed(ac) {
    const length = ac.sampleRate * 2;
    const buf = ac.createBuffer(1, length, ac.sampleRate);
    const data = buf.getChannelData(0);
    let smoothed = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      smoothed = (smoothed + 0.03 * white) / 1.03;
      data[i] = smoothed * 2.4;
    }
    const src = ac.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    crowdFilter = ac.createBiquadFilter();
    crowdFilter.type = 'bandpass';
    crowdFilter.frequency.value = 540;
    crowdFilter.Q.value = 0.7;

    crowdGain = ac.createGain();
    crowdGain.gain.value = 0.025;

    src.connect(crowdFilter);
    crowdFilter.connect(crowdGain);
    crowdGain.connect(ac.destination);
    src.start();
  }

  function playKick(power = 0.65) {
    const ac = ensureContext();
    if (!ac) return;
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140 + power * 60, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.11);
    gain.gain.setValueAtTime(0.18 + power * 0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  function playWhistle(kind = 'kickoff') {
    const ac = ensureContext();
    if (!ac) return;
    const now = ac.currentTime;
    const bursts = kind === 'fulltime' ? [0, 0.24, 0.5] : kind === 'goal' ? [0, 0.2] : [0];
    for (const offset of bursts) {
      const dur = kind === 'fulltime' && offset > 0.4 ? 0.42 : 0.18;
      const osc = ac.createOscillator();
      const lfo = ac.createOscillator();
      const lfoGain = ac.createGain();
      const gain = ac.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(2860, now + offset);
      lfo.frequency.setValueAtTime(34, now + offset);
      lfoGain.gain.setValueAtTime(110, now + offset);
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.linearRampToValueAtTime(0.085, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now + offset);
      lfo.start(now + offset);
      osc.stop(now + offset + dur + 0.02);
      lfo.stop(now + offset + dur + 0.02);
    }
  }

  function playPostClang() {
    const ac = ensureContext();
    if (!ac) return;
    const now = ac.currentTime;
    for (const freq of [620, 1180, 1890]) {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.34);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now);
      osc.stop(now + 0.36);
    }
  }

  function playCrowdRoar(intensity = 1.0) {
    const ac = ensureContext();
    if (!ac || !crowdGain || !crowdFilter) return;
    const now = ac.currentTime;
    crowdGain.gain.cancelScheduledValues(now);
    crowdGain.gain.setValueAtTime(crowdGain.gain.value, now);
    crowdGain.gain.linearRampToValueAtTime(0.05 + 0.14 * intensity, now + 0.14);
    crowdGain.gain.exponentialRampToValueAtTime(0.028, now + 2.2);
    crowdFilter.frequency.cancelScheduledValues(now);
    crowdFilter.frequency.setValueAtTime(crowdFilter.frequency.value, now);
    crowdFilter.frequency.linearRampToValueAtTime(1150, now + 0.2);
    crowdFilter.frequency.exponentialRampToValueAtTime(540, now + 2.1);
  }

  // Continuous tension: the bed swells as the ball nears either penalty area.
  function setCrowdEnergy(level) {
    if (!ctx || !crowdGain || !crowdFilter) return;
    const clamped = Math.max(0, Math.min(1, level));
    crowdGain.gain.setTargetAtTime(0.024 + clamped * 0.045, ctx.currentTime, 0.25);
    crowdFilter.frequency.setTargetAtTime(500 + clamped * 380, ctx.currentTime, 0.25);
  }

  function toggleMute() {
    muted = !muted;
    if (crowdGain && ctx) crowdGain.gain.setTargetAtTime(muted ? 0 : 0.025, ctx.currentTime, 0.05);
    return muted;
  }

  return {
    unlock: ensureContext,
    playKick,
    playWhistle,
    playPostClang,
    playCrowdRoar,
    setCrowdEnergy,
    toggleMute,
    isMuted: () => muted,
  };
}
