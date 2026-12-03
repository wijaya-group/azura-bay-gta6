// Sound for AZURA BAY 3D, all synthesised with WebAudio: three radio
// stations (a synthwave loop, a latin groove and a slow night drive), plus
// an engine hum that follows the car's speed, a two-tone siren that fades in
// with the wanted level, gunshots and pickups. Nothing is loaded from a file.

const STATIONS = [
  { name: 'AZURA FM 98.6 — Sunset Drive', bpm: 96, bass: [55, 55, 65.41, 49], lead: [220, 261.63, 329.63, 261.63] },
  { name: 'PALMA 88 — Latin Nights', bpm: 112, bass: [65.41, 49, 55, 58.27], lead: [329.63, 392, 440, 392] },
  { name: 'NEON 101 — Night Cruise', bpm: 80, bass: [49, 43.65, 55, 49], lead: [196, 246.94, 293.66, 246.94] },
];

export function createAudio() {
  return {
    ctx: null,
    master: null,
    musicGain: null,
    sfxGain: null,
    station: 0,
    muted: false,
    started: false,
    step: 0,
    nextStepT: 0,
    engineOsc: null,
    engineGain: null,
    sirenOsc: null,
    sirenGain: null,
  };
}

export function stationName(audio) {
  return STATIONS[audio.station].name;
}

export function nextStation(audio) {
  audio.station = (audio.station + 1) % STATIONS.length;
  audio.step = 0;
  return STATIONS[audio.station].name;
}

export function toggleMute(audio) {
  audio.muted = !audio.muted;
  if (audio.master) audio.master.gain.value = audio.muted ? 0 : 0.6;
  return audio.muted;
}

export function ensureAudio(audio) {
  if (audio.started) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    audio.ctx = new AC();
    audio.master = audio.ctx.createGain();
    audio.master.gain.value = audio.muted ? 0 : 0.6;
    audio.master.connect(audio.ctx.destination);
    audio.musicGain = audio.ctx.createGain();
    audio.musicGain.gain.value = 0.3;
    audio.musicGain.connect(audio.master);
    audio.sfxGain = audio.ctx.createGain();
    audio.sfxGain.gain.value = 0.9;
    audio.sfxGain.connect(audio.master);
    audio.engineOsc = audio.ctx.createOscillator();
    audio.engineOsc.type = 'sawtooth';
    audio.engineOsc.frequency.value = 50;
    audio.engineGain = audio.ctx.createGain();
    audio.engineGain.gain.value = 0;
    audio.engineOsc.connect(audio.engineGain);
    audio.engineGain.connect(audio.master);
    audio.engineOsc.start();
    audio.sirenOsc = audio.ctx.createOscillator();
    audio.sirenOsc.type = 'sine';
    audio.sirenOsc.frequency.value = 700;
    audio.sirenGain = audio.ctx.createGain();
    audio.sirenGain.gain.value = 0;
    audio.sirenOsc.connect(audio.sirenGain);
    audio.sirenGain.connect(audio.master);
    audio.sirenOsc.start();
    audio.started = true;
    audio.nextStepT = audio.ctx.currentTime + 0.1;
  } catch (e) {
    audio.started = false;
  }
}

function playNote(audio, freq, when, dur, type, vol) {
  const osc = audio.ctx.createOscillator();
  osc.type = type;
  osc.frequency.value = freq;
  const g = audio.ctx.createGain();
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(vol, when + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
  osc.connect(g);
  g.connect(audio.musicGain);
  osc.start(when);
  osc.stop(when + dur + 0.05);
}

// One sequencer step per call: a bass note on the beat, a lead note every
// other step, keeping the loop tight and cheap.
export function updateRadio(audio, dt) {
  if (!audio.started) return;
  const st = STATIONS[audio.station];
  const stepDur = 60 / st.bpm / 2;
  while (audio.ctx.currentTime >= audio.nextStepT) {
    const when = audio.nextStepT;
    const i = audio.step % 4;
    playNote(audio, st.bass[i], when, stepDur * 0.9, 'triangle', 0.5);
    if (audio.step % 2 === 0) {
      playNote(audio, st.lead[(audio.step / 2) % 4], when, stepDur * 1.6, 'sine', 0.22);
    }
    audio.step += 1;
    audio.nextStepT += stepDur;
  }
}

export function setEngine(audio, norm, driving) {
  if (!audio.started) return;
  audio.engineGain.gain.value = driving ? 0.05 + norm * 0.09 : 0;
  audio.engineOsc.frequency.value = 48 + norm * 90;
}

export function setSiren(audio, wanted) {
  if (!audio.started) return;
  audio.sirenGain.gain.value = wanted > 0 ? 0.03 + wanted * 0.012 : 0;
  audio.sirenOsc.frequency.value = 660 + Math.sin(performance.now() / 380) * 90;
}

// One-shot effects: a gunshot crack, a punch thud, a pickup chime, a crash
// thump. Each builds a tiny oscillator burst and lets it die on its own.
export function sfx(audio, kind) {
  if (!audio.started) return;
  try {
    const t = audio.ctx.currentTime;
    if (kind === 'shot') {
      const osc = audio.ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(900, t);
      osc.frequency.exponentialRampToValueAtTime(120, t + 0.09);
      const g = audio.ctx.createGain();
      g.gain.setValueAtTime(0.5, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
      osc.connect(g);
      g.connect(audio.sfxGain);
      osc.start(t);
      osc.stop(t + 0.12);
    } else if (kind === 'punch') {
      const osc = audio.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(160, t);
      osc.frequency.exponentialRampToValueAtTime(60, t + 0.12);
      const g = audio.ctx.createGain();
      g.gain.setValueAtTime(0.6, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      osc.connect(g);
      g.connect(audio.sfxGain);
      osc.start(t);
      osc.stop(t + 0.16);
    } else if (kind === 'pickup') {
      for (const [i, f] of [660, 880].entries()) {
        const osc = audio.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = f;
        const g = audio.ctx.createGain();
        const when = t + i * 0.07;
        g.gain.setValueAtTime(0.0001, when);
        g.gain.exponentialRampToValueAtTime(0.35, when + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, when + 0.16);
        osc.connect(g);
        g.connect(audio.sfxGain);
        osc.start(when);
        osc.stop(when + 0.2);
      }
    }
  } catch (e) {
    // Sound is garnish; a failure here must never break the game.
  }
}
