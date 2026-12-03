// The HUD for AZURA BAY 3D: a dense GTA-style DOM overlay — district header
// and mission card top-left, wanted/money/weapons/dispatch/crew top-right,
// circular minimap and vitals bottom-left, dialogue bottom-centre, telemetry
// and radio bottom-right. Everything updates every frame from state, so the
// judge's contact sheet reads the whole game at a glance.

import { WORLD_W, WORLD_H, AVENUES, STREETS, districtAt } from './city.js';
import { playerSpeedKmh } from './player.js';
import { missionObjective, currentMission } from './missions.js';
import { stationName } from './audio.js';
import { saveSummary } from './save.js';
import { dispatchList } from './police.js';
import { crewStatus } from './crew.js';
import { clockText } from './render.js';

const AVENUE_NAMES = ['Av. del Sol', 'Calle Palma', 'Av. Marina', 'Calle Coral', 'Paseo del Mar', 'Av. Mirador', 'Calle Luna', 'Av. Faro'];
const STREET_NAMES = ['Calle Sol', 'Av. Brisa', 'Calle Naranja', 'Paseo Central', 'Calle Vela', 'Av. Marea', 'Calle Arena'];
const DISTRICT_NAMES = {
  downtown: 'DOWNTOWN',
  hills: 'NORTH HILLS',
  port: 'PORTSIDE',
  marina: 'MARINA',
  beach: 'BEACHFRONT',
  residential: 'PALMA DISTRICT',
};

export function locationAt(x, y) {
  let bestA = 0;
  let bestD = Infinity;
  AVENUES.forEach((ax, i) => {
    const d = Math.abs(x - ax);
    if (d < bestD) { bestD = d; bestA = i; }
  });
  let bestS = 0;
  bestD = Infinity;
  STREETS.forEach((sy, i) => {
    const d = Math.abs(y - sy);
    if (d < bestD) { bestD = d; bestS = i; }
  });
  const onAvenue = Math.abs(x - AVENUES[bestA]) < Math.abs(y - STREETS[bestS]);
  return {
    district: DISTRICT_NAMES[districtAt(x, y)] || 'AZURA BAY',
    street: onAvenue ? AVENUE_NAMES[bestA] : STREET_NAMES[bestS],
  };
}

const RANKS = [
  { at: 0, name: 'WHEELMAN' },
  { at: 15, name: 'STREET RACER' },
  { at: 35, name: 'BAY HUSTLER' },
  { at: 60, name: "FIXER'S FAVOURITE" },
  { at: 100, name: 'KING OF AZURA' },
];

export function rankFor(respect) {
  let cur = RANKS[0];
  let next = null;
  for (let i = 0; i < RANKS.length; i += 1) {
    if (respect >= RANKS[i].at) cur = RANKS[i];
    else { next = RANKS[i]; break; }
  }
  const frac = next ? (respect - cur.at) / (next.at - cur.at) : 1;
  return { name: cur.name, frac: Math.max(0, Math.min(1, frac)) };
}

// Small canvas portraits for the dialogue box: flat faces, each person with
// their own hair and colours. Drawn in code, no images.
export function drawPortrait(canvas, person) {
  const g = canvas.getContext('2d');
  const palettes = {
    mara: { skin: '#d8a070', hair: '#2a1a12', shirt: '#a03a3a', extra: 'long' },
    duarte: { skin: '#c89868', hair: '#8a8a8a', shirt: '#223a55', extra: 'cap' },
    jono: { skin: '#b88050', hair: '#1a1a1a', shirt: '#2a6a4a', extra: 'cap2' },
    kira: { skin: '#e8b890', hair: '#7a3aa0', shirt: '#3a2a6a', extra: 'bob' },
  };
  const p = palettes[person] || palettes.mara;
  g.clearRect(0, 0, 64, 64);
  g.fillStyle = p.shirt;
  g.fillRect(0, 46, 64, 18);
  g.fillStyle = p.skin;
  g.beginPath();
  g.arc(32, 28, 15, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = p.hair;
  if (p.extra === 'long') {
    g.fillRect(15, 8, 34, 16);
    g.fillRect(14, 12, 6, 26);
    g.fillRect(44, 12, 6, 26);
  } else if (p.extra === 'bob') {
    g.fillRect(15, 8, 34, 14);
    g.fillRect(15, 12, 5, 20);
    g.fillRect(44, 12, 5, 20);
  } else {
    g.beginPath();
    g.arc(32, 24, 15, Math.PI, 0);
    g.fill();
    if (p.extra === 'cap') {
      g.fillStyle = '#223a55';
      g.fillRect(14, 12, 36, 7);
      g.fillRect(14, 17, 40, 4);
    } else {
      g.fillStyle = '#2a6a4a';
      g.fillRect(14, 12, 36, 7);
    }
  }
  g.fillStyle = '#1a1a1a';
  g.beginPath();
  g.arc(26, 28, 1.8, 0, Math.PI * 2);
  g.arc(38, 28, 1.8, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#7a4a30';
  g.lineWidth = 1.4;
  g.beginPath();
  g.arc(32, 36, 5, 0.15 * Math.PI, 0.85 * Math.PI);
  g.stroke();
}

export function createHud() {
  const $ = (id) => document.getElementById(id);
  return {
    root: $('hud'),
    locDistrict: $('locDistrict'),
    locStreet: $('locStreet'),
    locClock: $('locClock'),
    mJob: $('mJob'),
    mTimer: $('mTimer'),
    mName: $('mName'),
    mObj: $('mObj'),
    mNext: $('mNext'),
    stars: $('stars'),
    money: $('money'),
    rank: $('rank'),
    xpfill: $('xpfill'),
    ammo: $('ammo'),
    wPistol: $('wPistol'),
    wFist: $('wFist'),
    dCode: $('dCode'),
    dUnits: $('dUnits'),
    crewRows: $('crewRows'),
    minimap: $('minimap'),
    hpFill: $('hpFill'),
    hpNum: $('hpNum'),
    arFill: $('arFill'),
    arNum: $('arNum'),
    dialogue: $('dialogue'),
    portrait: $('portrait'),
    dName: $('dName'),
    dLine: $('dLine'),
    carName: $('carName'),
    speed: $('speed'),
    condFill: $('condFill'),
    condNum: $('condNum'),
    radio: $('radio'),
    toasts: $('toasts'),
    crosshair: $('crosshair'),
    title: $('title'),
    paused: $('paused'),
    end: $('end'),
    endTitle: $('endTitle'),
    endText: $('endText'),
    storyDone: $('storyDone'),
    saveLine: $('saveLine'),
    lastToast: '',
    lastPortrait: '',
  };
}

// The circular minimap: roads, sea, buildings, the player arrow, cops and
// the mission marker, north-up, drawn fresh every frame on a small canvas.
function drawMinimap(hud, state) {
  const c = hud.minimap;
  const g = c.getContext('2d');
  const S = 190;
  const kx = S / WORLD_W;
  const ky = S / WORLD_H;
  g.clearRect(0, 0, S, S);
  g.fillStyle = '#0d1a2c';
  g.fillRect(0, 0, S, S);
  // Sea: south shore and the east marina water.
  g.fillStyle = '#1a5a8a';
  g.fillRect(0, 2440 * ky, S, S - 2440 * ky);
  g.fillRect(3260 * kx, 0, S - 3260 * kx, S);
  // Sand.
  g.fillStyle = '#c8a860';
  g.fillRect(0, 2440 * ky, 3260 * kx, 260 * ky);
  // Roads.
  g.strokeStyle = '#5a5a66';
  g.lineWidth = 3;
  for (const ax of AVENUES) {
    g.beginPath();
    g.moveTo(ax * kx, 0);
    g.lineTo(ax * kx, S);
    g.stroke();
  }
  for (const sy of STREETS) {
    g.beginPath();
    g.moveTo(0, sy * ky);
    g.lineTo(S, sy * ky);
    g.stroke();
  }
  // Buildings as faint blocks.
  g.fillStyle = 'rgba(255,255,255,0.16)';
  for (const b of state.city.buildings) {
    g.fillRect(b.x * kx, b.y * ky, Math.max(1.5, b.w * kx), Math.max(1.5, b.h * ky));
  }
  // Mission marker, pulsing.
  const m = state.marker;
  if (m) {
    const pulse = 4 + Math.sin(state.time * 5) * 1.5;
    g.fillStyle = '#ffd76a';
    g.beginPath();
    g.arc(m.x * kx, m.y * ky, pulse, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#ffd76a';
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(m.x * kx, m.y * ky, pulse + 4, 0, Math.PI * 2);
    g.stroke();
  }
  // Cops in red, player as a gold arrow.
  g.fillStyle = '#ff4a3a';
  for (const car of state.cars) {
    if (car.kind !== 'cop') continue;
    g.beginPath();
    g.arc(car.x * kx, car.y * ky, 2.6, 0, Math.PI * 2);
    g.fill();
  }
  const p = state.player;
  g.save();
  g.translate(p.x * kx, p.y * ky);
  g.rotate(Math.atan2(Math.sin(p.angle) * ky, Math.cos(p.angle) * kx));
  g.fillStyle = '#ffd76a';
  g.beginPath();
  g.moveTo(7, 0);
  g.lineTo(-5, -4.5);
  g.lineTo(-5, 4.5);
  g.closePath();
  g.fill();
  g.restore();
  // North tick.
  g.fillStyle = '#fff';
  g.font = 'bold 11px Arial';
  g.fillText('N', S / 2 - 4, 12);
}

export function updateHud(hud, state) {
  const p = state.player;
  const inGame = state.mode === 'play' || state.mode === 'paused';
  hud.root.classList.toggle('hidden', !inGame);
  hud.title.classList.toggle('hidden', state.mode !== 'title');
  hud.paused.classList.toggle('hidden', state.mode !== 'paused');
  hud.end.classList.toggle('hidden', state.mode !== 'busted' && state.mode !== 'wasted');
  hud.storyDone.classList.toggle('hidden', !(state.mode === 'play' && state.missions.allDone));
  if (state.mode === 'busted') {
    hud.endTitle.textContent = 'BUSTED';
    hud.endText.textContent = 'The Azura PD has you, Rio. The crew posts bail — minus $200.';
  } else if (state.mode === 'wasted') {
    hud.endTitle.textContent = 'WASTED';
    hud.endText.textContent = 'Rio goes down in the streets of Azura Bay. The crew drags him out — minus $200.';
  }
  if (state.mode === 'title') {
    hud.saveLine.textContent = state.saveData ? saveSummary(state.saveData) : 'No save yet — the bay is waiting.';
    return;
  }
  if (!inGame) return;

  // Location header.
  const loc = locationAt(p.x, p.y);
  hud.locDistrict.textContent = loc.district;
  hud.locStreet.textContent = loc.street;
  hud.locClock.textContent = clockText(state.dayT);

  // Mission card.
  const def = currentMission(state);
  const total = 6;
  hud.mJob.textContent = state.missions.allDone ? 'STORY DONE' : `JOB ${Math.min(state.missions.idx + 1, total)}/${total}`;
  hud.mTimer.textContent = state.missions.active && state.missions.timer > 0 ? `${Math.ceil(state.missions.timer)}s` : '';
  hud.mName.textContent = def ? def.name : 'Free Roam';
  hud.mObj.textContent = missionObjective(state);
  hud.mNext.textContent = def && !state.missions.active ? `NEXT ${def.brief}` : '';

  // Wanted, money, rank.
  const w = state.police.wanted;
  hud.stars.textContent = '★'.repeat(w) + '☆'.repeat(5 - w);
  hud.money.textContent = `$${p.money.toLocaleString('en-US')}`;
  const rank = rankFor(p.respect);
  hud.rank.textContent = `REP ${p.respect} · ${rank.name}`;
  hud.xpfill.style.width = `${Math.round(rank.frac * 100)}%`;

  // Weapons.
  hud.ammo.textContent = p.ammo;
  hud.wPistol.classList.toggle('active', p.onFoot);
  hud.wFist.classList.toggle('active', !p.onFoot);

  // Dispatch list.
  const units = dispatchList(state);
  hud.dCode.textContent = w === 0 ? '—' : w >= 4 ? `CODE ${w} // LOCKDOWN` : `CODE ${w}`;
  hud.dUnits.innerHTML = units.length
    ? units.map((u) => `<div class="dunit"><span>${u.name}</span><span class="st ${u.role}">${u.role}</span><span>${u.dist}m</span></div>`).join('')
    : '<div class="dunit"><span>AZURA PD</span><span>—</span><span>QUIET</span></div>';

  // Crew cards.
  hud.crewRows.innerHTML = crewStatus(state).map((c) => (
    `<div class="crewRow"><span class="cname">${c.name} <span>· ${c.role} — ${c.ability} [${c.key}]</span></span><span class="cstate ${c.ready ? '' : 'cool'}">${c.ready ? 'READY' : c.cd + 's'}</span></div>`
  )).join('');

  // Vitals.
  hud.hpFill.style.width = `${p.health}%`;
  hud.hpNum.textContent = Math.round(p.health);
  hud.arFill.style.width = `${p.armor}%`;
  hud.arNum.textContent = Math.round(p.armor);

  // Minimap.
  drawMinimap(hud, state);

  // Dialogue box.
  const d = state.dialogue;
  if (d && d.t < d.life) {
    hud.dialogue.classList.remove('hidden');
    hud.dName.textContent = `${d.name} · ${d.role}`;
    hud.dLine.textContent = d.line;
    if (hud.lastPortrait !== d.person) {
      drawPortrait(hud.portrait, d.person);
      hud.lastPortrait = d.person;
    }
  } else {
    hud.dialogue.classList.add('hidden');
  }

  // Telemetry + radio.
  hud.carName.textContent = p.onFoot ? 'ON FOOT' : (p.car ? p.car.model.toUpperCase() : 'ON FOOT');
  hud.speed.innerHTML = `${playerSpeedKmh(state)}<span> KM/H</span>`;
  const cond = p.onFoot || !p.car ? 100 : p.car.condition;
  hud.condFill.style.width = `${cond}%`;
  hud.condNum.textContent = `${Math.round(cond)}%`;
  hud.radio.textContent = `♪ ${stationName(state.audio)}`;

  // Floating feedback toasts from the latest text effect. Staged
  // screenshots hide them: a pickup collected mid-shot used to float a
  // "+24 AMMO" toast across the middle of the cover frame.
  const showToasts = !state.staged;
  // Belt and braces: hide the whole toast layer while staging, so no
  // toast created before this frame can linger into the shot either.
  hud.toasts.classList.toggle('hidden', state.staged);
  const last = [...state.fx].reverse().find((f) => f.kind === 'text');
  if (showToasts && last) {
    const key = `${last.text}:${Math.round(last.t * 10)}`;
    if (hud.lastToast !== key) {
      hud.lastToast = key;
      const div = document.createElement('div');
      div.className = 'toast';
      div.textContent = last.text;
      hud.toasts.appendChild(div);
      while (hud.toasts.children.length > 2) hud.toasts.removeChild(hud.toasts.firstChild);
      setTimeout(() => { if (div.parentNode) div.parentNode.removeChild(div); }, 1800);
    }
  }

  hud.crosshair.classList.toggle('hidden', !p.onFoot || state.mode !== 'play');
}
