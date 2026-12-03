// Rio Vega's story: six missions across Azura Bay, played in order. Each
// mission is a small state machine with an objective, a marker on the map, a
// timer where the story needs one, and a cash reward. Mara Voss, the fixer,
// talks Rio through every job; Chief Duarte of the Azura PD talks back when
// the heat rises. Dialogue lines are set on state.dialogue for the HUD.

import { addWanted } from './police.js';
import { spawnGuard } from './peds.js';

export const MISSIONS = [
  {
    id: 'pickup',
    name: 'The Pickup',
    brief: 'Mara needs a package from the docks. Drive to the marker and grab it.',
    reward: 500,
    respect: 10,
  },
  {
    id: 'getaway',
    name: 'Getaway',
    brief: 'The pickup went loud — the cops are on you. Lose them. Wanted to zero.',
    reward: 800,
    respect: 15,
  },
  {
    id: 'sprint',
    name: 'Sunset Sprint',
    brief: 'The crew is testing you: four checkpoints across the bay before the clock dies.',
    reward: 1000,
    respect: 15,
  },
  {
    id: 'delivery',
    name: 'The Delivery',
    brief: 'Cross town to the marina before the clock runs out. Do not stop.',
    reward: 1200,
    respect: 20,
  },
  {
    id: 'heist',
    name: 'The Heist',
    brief: 'A Comet GT sits in a guarded lot by the port. Take it — and the cash.',
    reward: 2500,
    respect: 30,
  },
  {
    id: 'lastrun',
    name: 'The Last Run',
    brief: 'Five stars. Reach the beach finish line and make the whole city watch.',
    reward: 5000,
    respect: 50,
  },
];

export function createMissions() {
  return {
    idx: 0,
    active: false,
    stage: 'idle',
    timer: 0,
    target: null,
    done: false,
    allDone: false,
    started: false,
    checkpoint: 0,
    garageSet: false,
  };
}

const STAGES = {
  pickup: { x: 3360, y: 1280, r: 70 },
  getaway: { x: 1900, y: 1280, r: 90 },
  sprint: { x: 640, y: 560, r: 80 },
  delivery: { x: 3300, y: 2360, r: 80 },
  heist: { x: 420, y: 920, r: 90 },
  lastrun: { x: 1800, y: 2600, r: 100 },
};

const STARTS = {
  pickup: { x: 3360, y: 1280, r: 70 },
  getaway: { x: 1900, y: 1280, r: 90 },
  sprint: { x: 1900, y: 1280, r: 90 },
  delivery: { x: 1900, y: 1280, r: 90 },
  heist: { x: 420, y: 920, r: 90 },
  lastrun: { x: 1900, y: 1280, r: 90 },
};

const SPRINT_POINTS = [
  { x: 640, y: 560, r: 80 },
  { x: 2320, y: 920, r: 80 },
  { x: 2740, y: 2000, r: 80 },
  { x: 1060, y: 2360, r: 80 },
];

export function currentMission(state) {
  return MISSIONS[state.missions.idx] || null;
}

export function missionObjective(state) {
  const m = state.missions;
  if (m.allDone) return 'Azura Bay is yours, Rio. Free roam — cause trouble.';
  const def = currentMission(state);
  if (!def) return '';
  if (!m.active) return `Next: ${def.name} — drive to the marker to start.`;
  if (m.stage === 'goto') return `${def.name}: reach the marker.`;
  if (m.stage === 'escape') return `${def.name}: lose the cops — wanted to zero.`;
  if (m.stage === 'race') return `${def.name}: checkpoint ${m.checkpoint + 1} of ${SPRINT_POINTS.length} — beat the clock.`;
  if (m.stage === 'timed') return `${def.name}: reach the marker before the clock.`;
  if (m.stage === 'steal') return `${def.name}: steal the Comet GT and get it to the garage.`;
  if (m.stage === 'survive') return `${def.name}: reach the beach finish line.`;
  return def.brief;
}

// Put a line in the dialogue box: person key, name, role and the line.
export function say(state, person, name, role, line) {
  state.dialogue = { person, name, role, line, t: 0, life: 4.5 };
}

const MARA_LINES = {
  pickup: 'Package is waiting at the docks, Rio. Quick hands, no noise.',
  getaway: 'They saw your face, Rio. Lose them — every last one.',
  sprint: 'The crew wants proof you are still the fastest in the bay. Four gates, one clock.',
  delivery: 'The marina buyer does not wait, Rio. Drive like the bay is burning.',
  heist: 'A red Comet GT in the port lot, three guards. Bring me the car and the cash.',
  lastrun: 'Five stars, Rio. The whole city is watching. Make it the last run.',
};

export function startMission(state) {
  const m = state.missions;
  const def = currentMission(state);
  if (!def || m.active) return;
  m.active = true;
  m.started = true;
  const spot = STAGES[def.id];
  m.target = { x: spot.x, y: spot.y, r: spot.r };
  m.timer = 0;
  m.checkpoint = 0;
  m.garageSet = false;
  if (def.id === 'pickup') m.stage = 'goto';
  if (def.id === 'getaway') {
    m.stage = 'escape';
    addWanted(state, 2);
  }
  if (def.id === 'sprint') {
    m.stage = 'race';
    m.timer = 110;
    m.target = { ...SPRINT_POINTS[0] };
  }
  if (def.id === 'delivery') {
    m.stage = 'timed';
    m.timer = 95;
  }
  if (def.id === 'heist') {
    m.stage = 'steal';
    spawnGuard(state, 380, 880);
    spawnGuard(state, 470, 960);
    spawnGuard(state, 420, 1010);
  }
  if (def.id === 'lastrun') {
    m.stage = 'survive';
    m.timer = 150;
    addWanted(state, 5 - state.police.wanted);
  }
  say(state, 'mara', 'MARA VOSS', 'FIXER', MARA_LINES[def.id]);
  state.fx.push({ kind: 'text', x: state.player.x, y: state.player.y - 60, text: def.name.toUpperCase(), t: 0, life: 2 });
  state.fx.push({ kind: 'text', x: state.player.x, y: state.player.y - 34, text: def.brief, t: 0, life: 2.6 });
}

function completeMission(state) {
  const m = state.missions;
  const def = currentMission(state);
  if (!def) return;
  const p = state.player;
  p.money += def.reward;
  p.respect += def.respect;
  state.fx.push({ kind: 'text', x: p.x, y: p.y - 60, text: `${def.name.toUpperCase()} — DONE`, t: 0, life: 2.2 });
  state.fx.push({ kind: 'text', x: p.x, y: p.y - 34, text: `+$${def.reward}  +${def.respect} respect`, t: 0, life: 2.6 });
  m.idx += 1;
  m.active = false;
  m.stage = 'idle';
  m.target = null;
  if (m.idx >= MISSIONS.length) {
    m.allDone = true;
    say(state, 'mara', 'MARA VOSS', 'FIXER', 'Six jobs, Rio. The bay is yours — every street, every cop, every sunset.');
    state.fx.push({ kind: 'text', x: p.x, y: p.y - 90, text: 'STORY COMPLETE — AZURA BAY IS YOURS', t: 0, life: 3 });
  } else {
    say(state, 'mara', 'MARA VOSS', 'FIXER', `${def.name} done. $${def.reward} in your pocket — next job is waiting at the marker.`);
  }
  if (state.saveGame) state.saveGame();
}

function failMission(state, reason) {
  const m = state.missions;
  m.active = false;
  m.stage = 'idle';
  m.target = null;
  m.timer = 0;
  say(state, 'mara', 'MARA VOSS', 'FIXER', `That one slipped, Rio — ${reason}. Shake it off, the marker is still there.`);
  state.fx.push({ kind: 'text', x: state.player.x, y: state.player.y - 50, text: `MISSION FAILED — ${reason}`, t: 0, life: 2.4 });
}

export function updateMissions(state, dt) {
  const m = state.missions;
  const p = state.player;
  if (!m.active) {
    const def = currentMission(state);
    if (def && !m.allDone) {
      const spot = STARTS[def.id];
      const dx = p.x - spot.x;
      const dy = p.y - spot.y;
      if (dx * dx + dy * dy < spot.r * spot.r) startMission(state);
    }
    return;
  }
  const def = currentMission(state);
  const t = m.target;
  const dx = t ? p.x - t.x : 0;
  const dy = t ? p.y - t.y : 0;
  const atTarget = t && dx * dx + dy * dy < t.r * t.r;

  if (m.stage === 'goto' && atTarget) {
    state.fx.push({ kind: 'text', x: p.x, y: p.y - 40, text: 'PACKAGE SECURED', t: 0, life: 1.6 });
    completeMission(state);
  } else if (m.stage === 'escape') {
    if (state.police.wanted === 0) completeMission(state);
  } else if (m.stage === 'race') {
    m.timer -= dt;
    if (atTarget) {
      m.checkpoint += 1;
      state.fx.push({ kind: 'text', x: p.x, y: p.y - 40, text: `CHECKPOINT ${m.checkpoint} OF ${SPRINT_POINTS.length}`, t: 0, life: 1.4 });
      if (m.checkpoint >= SPRINT_POINTS.length) {
        completeMission(state);
      } else {
        m.target = { ...SPRINT_POINTS[m.checkpoint] };
      }
    } else if (m.timer <= 0) {
      failMission(state, 'out of time');
    }
  } else if (m.stage === 'timed') {
    m.timer -= dt;
    if (atTarget) completeMission(state);
    else if (m.timer <= 0) failMission(state, 'out of time');
  } else if (m.stage === 'steal') {
    const inComet = !p.onFoot && p.car && p.car.model === 'Comet GT';
    if (inComet && !m.garageSet) {
      m.garageSet = true;
      m.target = { x: 2900, y: 560, r: 90 };
    }
    if (inComet && m.garageSet && atTarget) {
      p.money += 400;
      completeMission(state);
    }
  } else if (m.stage === 'survive') {
    m.timer -= dt;
    if (atTarget) completeMission(state);
    else if (m.timer <= 0) failMission(state, 'the run went cold');
  }
  if (m.stage === 'steal' && !m.garageSet) {
    m.target = { x: 420, y: 920, r: 90 };
  }
}

export function nextMissionMarker(state) {
  const m = state.missions;
  if (m.active && m.target) return m.target;
  const def = currentMission(state);
  if (!def || m.allDone) return null;
  const spot = STARTS[def.id];
  return { x: spot.x, y: spot.y, r: spot.r };
}

// Chief Duarte taunts the player once when the heat first hits three stars.
export function maybeTaunt(state) {
  if (state.police.wanted >= 3 && !state.duarteSaid) {
    state.duarteSaid = true;
    say(state, 'duarte', 'CHIEF DUARTE', 'AZURA PD', 'All units, the Vega boy is loose again. I want his car in the yard by sunset.');
  }
  if (state.police.wanted === 0 && state.duarteSaid) {
    state.duarteSaid = false;
  }
}
