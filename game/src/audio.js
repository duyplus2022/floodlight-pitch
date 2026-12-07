// Procedural Web Audio, synthesized live: no sound files, no network.
// A looped band of filtered noise forms the crowd bed under the match,
// while kicks, whistles, post clangs and goal roars are all built on the
// spot. The audio context only wakes after a user gesture, as browsers ask.

const WHISTLE_CHARTS = {
  kickoff: { starts: [0], lastDur: 0.18 },
  goal: { starts: [0, 0.2], lastDur: 0.18 },
  fulltime: { starts: [0, 0.24, 0.5], lastDur: 0.42 },
};

export function createStadiumAudio() {
  let ac = null;
  let silent = false;
  let crowdGain = null;
  let crowdFilter = null;

  function wakeAudio() {
    if (silent) return null;
    if (ac !== null) {
      if (ac.state === 'suspended') ac.resume().catch(() => {});
      return ac;
    }
    const Ctor = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (Ctor === undefined) return null;
    let fresh = null;
    try {
      fresh = new Ctor();
    } catch {
      return null;
    }
    ac = fresh;
    startBed(ac);
    return ac;
  }

  // Smoothed noise through a bandpass: the room tone of a full stadium.
  function startBed(au) {
    const samples = au.sampleRate * 2;
    const buf = au.createBuffer(1, samples, au.sampleRate);
    const channel = buf.getChannelData(0);
    let level = 0;
    let i = 0;
    while (i < samples) {
      const white = Math.random() * 2 - 1;
      level = (level + 0.03 * white) / 1.03;
      channel[i] = level * 2.4;
      i += 1;
    }
    const src = au.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    crowdFilter = au.createBiquadFilter();
    crowdFilter.type = 'bandpass';
    crowdFilter.frequency.value = 540;
    crowdFilter.Q.value = 0.7;

    crowdGain = au.createGain();
    crowdGain.gain.value = 0.025;

    src.connect(crowdFilter);
    crowdFilter.connect(crowdGain);
    crowdGain.connect(au.destination);
    src.start();
  }

  // One short tone: an oscillator with a gain envelope that opens and dies.
  // `s` carries the shape: type, start/end pitch, delay, length, peak,
  // and an optional wobble (LFO rate + depth) for the whistle's trill.
  function blip(au, s) {
    const t0 = au.currentTime + (s.at ?? 0);
    const osc = au.createOscillator();
    const gain = au.createGain();
    osc.type = s.type ?? 'sine';
    osc.frequency.setValueAtTime(s.from, t0);
    if (s.to !== undefined && s.to !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, s.to), t0 + s.dur);
    }
    if (s.wobbleHz !== undefined && s.wobbleHz > 0) {
      const wob = au.createOscillator();
      const amount = au.createGain();
      wob.frequency.setValueAtTime(s.wobbleHz, t0);
      amount.gain.setValueAtTime(s.wobbleAmt ?? 0, t0);
      wob.connect(amount);
      amount.connect(osc.frequency);
      wob.start(t0);
      wob.stop(t0 + s.dur + 0.02);
    }
    gain.gain.setValueAtTime(0.001, t0);
    gain.gain.linearRampToValueAtTime(s.peak, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + s.dur);
    osc.connect(gain);
    gain.connect(au.destination);
    osc.start(t0);
    osc.stop(t0 + s.dur + 0.02);
  }

  function playKick(force) {
    const strength = force === undefined ? 0.65 : force;
    const au = wakeAudio();
    if (au === null) return;
    blip(au, {
      type: 'triangle',
      from: 140 + strength * 60,
      to: 42,
      dur: 0.13,
      peak: 0.18 + strength * 0.16,
    });
  }

  function playWhistle(kind) {
    const which = kind === undefined ? 'kickoff' : kind;
    const au = wakeAudio();
    if (au === null) return;
    const chart = WHISTLE_CHARTS[which] ?? WHISTLE_CHARTS.kickoff;
    for (let i = 0; i < chart.starts.length; i++) {
      const isLast = i === chart.starts.length - 1;
      blip(au, {
        from: 2860,
        at: chart.starts[i],
        dur: isLast ? chart.lastDur : 0.18,
        peak: 0.085,
        wobbleHz: 34,
        wobbleAmt: 110,
      });
    }
  }

  function playPostClang() {
    const au = wakeAudio();
    if (au === null) return;
    const tones = [620, 1180, 1890];
    for (const tone of tones) {
      blip(au, { from: tone, dur: 0.34, peak: 0.08 });
    }
  }

  function playCrowdRoar(level) {
    const strength = level === undefined ? 1.0 : level;
    const au = wakeAudio();
    if (au === null || crowdGain === null || crowdFilter === null) return;
    const at = au.currentTime;
    crowdGain.gain.cancelScheduledValues(at);
    crowdGain.gain.setValueAtTime(crowdGain.gain.value, at);
    crowdGain.gain.linearRampToValueAtTime(0.05 + 0.14 * strength, at + 0.14);
    crowdGain.gain.exponentialRampToValueAtTime(0.028, at + 2.2);
    crowdFilter.frequency.cancelScheduledValues(at);
    crowdFilter.frequency.setValueAtTime(crowdFilter.frequency.value, at);
    crowdFilter.frequency.linearRampToValueAtTime(1150, at + 0.2);
    crowdFilter.frequency.exponentialRampToValueAtTime(540, at + 2.1);
  }

  // A slow swell: the bed rises as the ball creeps toward either box.
  function setCrowdEnergy(energy) {
    if (ac === null || crowdGain === null || crowdFilter === null) return;
    const clamped = energy < 0 ? 0 : energy > 1 ? 1 : energy;
    crowdGain.gain.setTargetAtTime(0.024 + clamped * 0.045, ac.currentTime, 0.25);
    crowdFilter.frequency.setTargetAtTime(500 + clamped * 380, ac.currentTime, 0.25);
  }

  function toggleMute() {
    silent = silent === false;
    if (crowdGain !== null && ac !== null) {
      crowdGain.gain.setTargetAtTime(silent ? 0 : 0.025, ac.currentTime, 0.05);
    }
    return silent;
  }

  return {
    unlock: wakeAudio,
    playKick,
    playWhistle,
    playPostClang,
    playCrowdRoar,
    setCrowdEnergy,
    toggleMute,
    isMuted: () => silent,
  };
}
