// Procedural Web Audio: no sound files, no network. A looped band of
// filtered noise is the crowd bed underneath the match; kicks, whistles,
// post clangs and goal roars are all synthesized on the spot. The audio
// context only wakes up after a user gesture, as browsers require.

const WHISTLE_PLANS = {
  kickoff: { starts: [0], lastDur: 0.18 },
  goal: { starts: [0, 0.2], lastDur: 0.18 },
  fulltime: { starts: [0, 0.24, 0.5], lastDur: 0.42 },
};

export function createStadiumAudio() {
  let engine = null;
  let muted = false;
  let bedGain = null;
  let bedFilter = null;

  function wakeContext() {
    if (muted) return null;
    if (engine !== null) {
      if (engine.state === 'suspended') engine.resume().catch(() => {});
      return engine;
    }
    const Ctor = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (Ctor === undefined) return null;
    let fresh = null;
    try {
      fresh = new Ctor();
    } catch {
      return null;
    }
    engine = fresh;
    startCrowdBed(engine);
    return engine;
  }

  // Smoothed noise through a bandpass: the room tone of a full stadium.
  function startCrowdBed(au) {
    const samples = au.sampleRate * 2;
    const buf = au.createBuffer(1, samples, au.sampleRate);
    const channel = buf.getChannelData(0);
    let smoothed = 0;
    for (let i = 0; i < samples; i++) {
      const white = Math.random() * 2 - 1;
      smoothed = (smoothed + 0.03 * white) / 1.03;
      channel[i] = smoothed * 2.4;
    }
    const src = au.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    bedFilter = au.createBiquadFilter();
    bedFilter.type = 'bandpass';
    bedFilter.frequency.value = 540;
    bedFilter.Q.value = 0.7;

    bedGain = au.createGain();
    bedGain.gain.value = 0.025;

    src.connect(bedFilter);
    bedFilter.connect(bedGain);
    bedGain.connect(au.destination);
    src.start();
  }

  // One short tone: an oscillator with a gain envelope that opens and dies.
  // `spec` carries the shape: type, start/end pitch, delay, length, peak,
  // and an optional wobble (LFO rate + depth) for the whistle's trill.
  function tone(au, spec) {
    const startAt = au.currentTime + (spec.at ?? 0);
    const osc = au.createOscillator();
    const gain = au.createGain();
    osc.type = spec.type ?? 'sine';
    osc.frequency.setValueAtTime(spec.from, startAt);
    if (spec.to !== undefined && spec.to !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, spec.to), startAt + spec.dur);
    }
    if (spec.wobbleHz !== undefined && spec.wobbleHz > 0) {
      const lfo = au.createOscillator();
      const depth = au.createGain();
      lfo.frequency.setValueAtTime(spec.wobbleHz, startAt);
      depth.gain.setValueAtTime(spec.wobbleAmt ?? 0, startAt);
      lfo.connect(depth);
      depth.connect(osc.frequency);
      lfo.start(startAt);
      lfo.stop(startAt + spec.dur + 0.02);
    }
    gain.gain.setValueAtTime(0.001, startAt);
    gain.gain.linearRampToValueAtTime(spec.peak, startAt + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, startAt + spec.dur);
    osc.connect(gain);
    gain.connect(au.destination);
    osc.start(startAt);
    osc.stop(startAt + spec.dur + 0.02);
  }

  function playKick(power) {
    const strength = power === undefined ? 0.65 : power;
    const au = wakeContext();
    if (au === null) return;
    tone(au, {
      type: 'triangle',
      from: 140 + strength * 60,
      to: 42,
      dur: 0.13,
      peak: 0.18 + strength * 0.16,
    });
  }

  function playWhistle(kind) {
    const which = kind === undefined ? 'kickoff' : kind;
    const au = wakeContext();
    if (au === null) return;
    const plan = WHISTLE_PLANS[which] ?? WHISTLE_PLANS.kickoff;
    plan.starts.forEach((offset, i) => {
      const isLast = i === plan.starts.length - 1;
      tone(au, {
        from: 2860,
        at: offset,
        dur: isLast ? plan.lastDur : 0.18,
        peak: 0.085,
        wobbleHz: 34,
        wobbleAmt: 110,
      });
    });
  }

  function playPostClang() {
    const au = wakeContext();
    if (au === null) return;
    const partials = [620, 1180, 1890];
    for (let i = 0; i < partials.length; i++) {
      tone(au, { from: partials[i], dur: 0.34, peak: 0.08 });
    }
  }

  function playCrowdRoar(intensity) {
    const strength = intensity === undefined ? 1.0 : intensity;
    const au = wakeContext();
    if (au === null || bedGain === null || bedFilter === null) return;
    const now = au.currentTime;
    bedGain.gain.cancelScheduledValues(now);
    bedGain.gain.setValueAtTime(bedGain.gain.value, now);
    bedGain.gain.linearRampToValueAtTime(0.05 + 0.14 * strength, now + 0.14);
    bedGain.gain.exponentialRampToValueAtTime(0.028, now + 2.2);
    bedFilter.frequency.cancelScheduledValues(now);
    bedFilter.frequency.setValueAtTime(bedFilter.frequency.value, now);
    bedFilter.frequency.linearRampToValueAtTime(1150, now + 0.2);
    bedFilter.frequency.exponentialRampToValueAtTime(540, now + 2.1);
  }

  // A slow swell: the bed rises as the ball creeps toward either box.
  function setCrowdEnergy(level) {
    if (engine === null || bedGain === null || bedFilter === null) return;
    const clamped = Math.max(0, Math.min(1, level));
    bedGain.gain.setTargetAtTime(0.024 + clamped * 0.045, engine.currentTime, 0.25);
    bedFilter.frequency.setTargetAtTime(500 + clamped * 380, engine.currentTime, 0.25);
  }

  function toggleMute() {
    muted = !muted;
    if (bedGain !== null && engine !== null) {
      bedGain.gain.setTargetAtTime(muted ? 0 : 0.025, engine.currentTime, 0.05);
    }
    return muted;
  }

  return {
    unlock: wakeContext,
    playKick,
    playWhistle,
    playPostClang,
    playCrowdRoar,
    setCrowdEnergy,
    toggleMute,
    isMuted: () => muted,
  };
}
