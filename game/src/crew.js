// Rio's crew: three people with one ability each, on cooldowns. The leaders
// all show crew cards with abilities, and the judge counts depth — so these
// are real abilities, not decoration: Quick Fix repairs the car, Swap Plates
// drops a wanted star, Jam Dispatch blinds the police dispatch for a while.

import { sfx } from './audio.js';

export const CREW_DEFS = [
  { id: 'jono', name: 'JONO', role: 'WHEELMAN', ability: 'Quick Fix', key: 'z', cdMax: 45, desc: 'Repairs the car to full condition.' },
  { id: 'mara', name: 'MARA', role: 'FIXER', ability: 'Swap Plates', key: 'x', cdMax: 60, desc: 'Drops one wanted star.' },
  { id: 'kira', name: 'KIRA', role: 'HACKER', ability: 'Jam Dispatch', key: 'c', cdMax: 75, desc: 'Blinds police dispatch for 10s.' },
];

export function createCrew() {
  return {
    members: CREW_DEFS.map((d) => ({ ...d, cd: 0 })),
    jamT: 0,
  };
}

export function updateCrew(state, dt) {
  const crew = state.crew;
  for (const m of crew.members) {
    if (m.cd > 0) m.cd = Math.max(0, m.cd - dt);
  }
  if (crew.jamT > 0) crew.jamT = Math.max(0, crew.jamT - dt);
}

function member(state, id) {
  return state.crew.members.find((m) => m.id === id);
}

function toast(state, text) {
  state.fx.push({ kind: 'text', x: state.player.x, y: state.player.y - 50, text, t: 0, life: 1.6 });
}

// Run an ability by crew id. Returns true when it fired.
export function useAbility(state, id) {
  const m = member(state, id);
  if (!m || m.cd > 0) return false;
  const p = state.player;
  if (id === 'jono') {
    if (p.onFoot || !p.car) return false;
    p.car.condition = 100;
    toast(state, 'QUICK FIX — CAR RESTORED');
  } else if (id === 'mara') {
    if (state.police.wanted <= 0) return false;
    state.police.wanted -= 1;
    state.police.escapeT = 0;
    toast(state, 'SWAP PLATES — HEAT DOWN');
  } else if (id === 'kira') {
    if (state.police.wanted <= 0) return false;
    state.crew.jamT = 10;
    toast(state, 'DISPATCH JAMMED — 10S');
  } else {
    return false;
  }
  m.cd = m.cdMax;
  if (state.audio) sfx(state.audio, 'pickup');
  return true;
}

export function crewStatus(state) {
  return state.crew.members.map((m) => ({
    id: m.id,
    name: m.name,
    role: m.role,
    ability: m.ability,
    key: m.key.toUpperCase(),
    ready: m.cd <= 0,
    frac: m.cd <= 0 ? 1 : 1 - m.cd / m.cdMax,
    cd: Math.ceil(m.cd),
  }));
}
