// AZURA BAY 3D — boot, game loop and staging. The world is built from one
// seed; the loop updates the player, traffic, pedestrians, police, missions
// and combat, then renders the Three.js scene and refreshes the DOM HUD.
// ?shot= stages a scene for screenshots (chase, jack, marina, night, start).
// The camera is a third-person chase cam: low behind the car, over the
// shoulder on foot, golden hour as the default look.

import { createInput, endFrame, wasPressed } from './input.js';
import { makeRng } from './random.js';
import { buildCity, buildCityMeshes } from './city.js';
import { createPlayer, createPlayerMesh, syncPlayerMesh, updatePlayerOnFoot, updatePlayerDriving, tryCarjack, exitCar, healPlayer } from './player.js';
import { spawnTraffic, spawnParked, updateTraffic, resolveCarBumps, createCar, CAR_MODELS, ensureCarMeshes, pruneCarMeshes, syncCarMeshes, setCarLights } from './cars.js';
import { spawnPeds, updatePeds, ensurePedMeshes, syncPedMeshes, prunePedMeshes } from './peds.js';
import { createPolice, updatePolice, addWanted, syncPoliceMeshes } from './police.js';
import { createMissions, updateMissions, nextMissionMarker, maybeTaunt } from './missions.js';
import { createCrew, updateCrew, useAbility } from './crew.js';
import { tryShoot, tryPunch, updateBullets, spawnPickups, updatePickups, syncBulletMeshes, syncPickupMeshes } from './combat.js';
import { createAudio, ensureAudio, updateRadio, setEngine, setSiren, nextStation, toggleMute, sfx } from './audio.js';
import { loadSave, writeSave, applySave } from './save.js';
import { createRenderer, updateCamera, updateDaylight } from './render.js';
import { createHud, updateHud } from './hud.js';
import { updateEffects, syncEffectMeshes } from './effects.js';

const canvas = document.getElementById('game');
const env = createRenderer(canvas);
const hud = createHud();

const params = new URLSearchParams(window.location.search);
const seed = Number(params.get('seed') || 20261121);
const shot = params.get('shot') || '';

function createState() {
  const rng = makeRng(seed);
  const city = buildCity(seed);
  const cityMeshes = buildCityMeshes(env.scene, city);
  const player = createPlayer(1900, 1280);
  player.mesh = createPlayerMesh();
  env.scene.add(player.mesh);
  const state = {
    seed,
    rng,
    city,
    cityMeshes,
    env,
    view: canvas,
    time: 0,
    dayT: 0.42,
    dayLocked: false,
    mode: 'title',
    modeT: 0,
    cruise: false,
    input: createInput(canvas),
    audio: createAudio(),
    player,
    cars: [],
    peds: [],
    bullets: [],
    pickups: [],
    fx: [],
    skids: [],
    police: createPolice(),
    missions: createMissions(),
    crew: createCrew(),
    dialogue: null,
    duarteSaid: false,
    marker: null,
    // True only for a ?shot= staging: staged frames hide floating toasts
    // and keep pedestrians off the road, so the screenshots are clean.
    // Normal play never sets it.
    staged: false,
    saveData: loadSave(),
    saveGame: null,
  };
  state.saveGame = () => writeSave(state);
  return state;
}

const state = createState();

// A debug handle for play-testing (read-only inspection from the console).
window.__azura = state;
// A step hook for headless play-tests: headless Chrome throttles rAF to
// ~2 fps in this VM, so tests drive the loop directly instead of waiting on
// the browser's frame clock. The shipped game runs on rAF; this only exists
// for the test driver.
window.__azura.step = (dtMs) => {
  const dt = Math.min(0.05, (dtMs || 16) / 1000);
  try {
    update(dt);
    render(dt);
    endFrame(state.input);
  } catch (e) {
    if (typeof console !== 'undefined') console.error(e);
  }
};
// Freeze the rAF loop (test driver only): without this, the background loop
// advances the game while the driver steps it, so staged shots end up
// several seconds further on than intended — the chase car reaches the map
// edge and the cops pile onto the camera.
window.__azura.freezeRaf = false;

// The world: traffic, parked cars, pedestrians and pickups.
spawnTraffic(state, 26);
spawnParked(state, 16);
spawnPeds(state, 42);
spawnPickups(state);

// The Comet GT the heist mission needs, parked in the guarded lot.
{
  const comet = CAR_MODELS.find((m) => m.name === 'Comet GT');
  const lotCar = createCar(420, 920, Math.PI / 2, comet, 'parked');
  lotCar.color = '#c83a3a';
  lotCar.driver = false;
  state.cars.push(lotCar);
}

// Staged scenes for screenshots: each one sets the time of day, the
// player's ride, the wanted level and a mission, then drops straight into
// play so the shot shows the game at its busiest. dayT maps to the clock:
// 0.50 is 18:00 golden hour, 0.30 is 13:12 midday, 0.54 is 18:58 dusk,
// 0.70 is 22:48 night.
function applyShot(state, name) {
  // Every staged scene is a clean frame: no floating toasts, no
  // pedestrians wandering onto the road.
  state.staged = true;
  const p = state.player;
  const putInCar = (modelName, x, y, angle, speed) => {
    const model = CAR_MODELS.find((m) => m.name === modelName) || CAR_MODELS[0];
    const car = createCar(x, y, angle, model, 'player');
    car.speed = speed;
    state.cars.push(car);
    p.onFoot = false;
    p.car = car;
    p.x = x;
    p.y = y;
    p.angle = angle;
    return car;
  };
  if (name === 'chase') {
    state.dayT = 0.50;
    state.dayLocked = true;
    state.cruise = true;
    putInCar('Comet GT', 1480, 1280, 0, 440);
    state.police.wanted = 3;
    state.missions.idx = 3;
    state.missions.active = true;
    state.missions.stage = 'timed';
    state.missions.timer = 62;
    state.missions.target = { x: 3300, y: 2360, r: 80 };
    const copSpots = [
      // Two flankers slightly ahead of the player car and out in the next
      // lane, holding formation so they read in the frame beside the
      // Comet GT. No tail unit: one that close to the camera fills the
      // bottom of the frame with its light bar. Both run at the Comet
      // GT's top speed so the player cannot outrun the shot.
      { x: 1510, y: 1225, speed: 560, formation: true },
      { x: 1490, y: 1335, speed: 560, formation: true },
    ];
    copSpots.forEach((s, i) => {
      const cop = createCar(s.x, s.y, 0, { name: 'Interceptor', w: 48, h: 22, topSpeed: 540, color: '#1a1a22' }, 'cop');
      cop.speed = s.speed;
      cop.formation = s.formation;
      cop.lightsT = i * 0.4;
      cop.callsign = ['AZURA-12', 'AZURA-19', 'AZURA-23'][i];
      cop.role = i === 0 ? 'RAMMING' : 'PURSUIT';
      state.cars.push(cop);
    });
    // No fresh spawns during the shot: the three staged units are the chase.
    state.police.spawnCd = 30;
    // No traffic in the player's lane ahead: the chase car must stay at
    // speed for the shot, not rear-end a slower car.
    state.dialogue = { person: 'mara', name: 'MARA VOSS', role: 'FIXER', line: 'The marina buyer does not wait, Rio. Drive like the bay is burning.', t: 0, life: 30 };
    state.mode = 'play';
  } else if (name === 'jack') {
    state.dayT = 0.30;
    state.dayLocked = true;
    p.x = 1900;
    p.y = 1280;
    // Face east down street 1280: the camera looks down the road with the
    // red car right ahead of Rio, instead of into the building across the
    // avenue.
    p.angle = 0;
    const steal = createCar(1968, 1280, 0, CAR_MODELS[1], 'parked');
    steal.color = '#c83a3a';
    steal.driver = false;
    state.cars.push(steal);
    const passer = createCar(1500, 1262, 0, CAR_MODELS[0], 'traffic');
    passer.speed = 160;
    state.cars.push(passer);
    state.dialogue = { person: 'jono', name: 'JONO', role: 'WHEELMAN', line: 'That red one, Rio. Keys are in it — take it and go.', t: 0, life: 30 };
    state.mode = 'play';
  } else if (name === 'marina') {
    state.dayT = 0.54;
    state.dayLocked = true;
    state.cruise = true;
    // Start west of the marina and cruise east toward the docks, so the
    // shot catches the car moving with the sea and the boats on its right —
    // and far enough out that the delivery is still running for the shot.
    putInCar('Marlin', 2200, 2360, 0, 260);
    state.missions.idx = 3;
    state.missions.active = true;
    state.missions.stage = 'timed';
    state.missions.timer = 44;
    state.missions.target = { x: 3300, y: 2360, r: 80 };
    const dockCar = createCar(3200, 2342, Math.PI, CAR_MODELS[6], 'traffic');
    dockCar.speed = 90;
    state.cars.push(dockCar);
    state.dialogue = { person: 'mara', name: 'MARA VOSS', role: 'FIXER', line: 'Buyer is on the pier, Rio. Do not stop — not for anyone.', t: 0, life: 30 };
    state.mode = 'play';
  } else if (name === 'night') {
    state.dayT = 0.70;
    state.dayLocked = true;
    state.cruise = true;
    putInCar('Suntide', 1500, 2000, 0, 400);
    addWanted(state, 5);
    // Park the helicopter in frame for the shot: ahead of the player on
    // the road centreline and low enough to read against the night sky,
    // so the heli and its searchlight cone are both visible. The orbit
    // would sweep it above the camera's view by the time the shot is
    // taken, which is why the first night frame lost it.
    if (state.police.heli) {
      const h = state.police.heli;
      h.fixed = true;
      h.alt = 75;
      h.x = state.player.x + 170;
      h.y = state.player.y + 10;
    }
    state.missions.idx = 5;
    state.missions.active = true;
    state.missions.stage = 'survive';
    state.missions.timer = 118;
    state.missions.target = { x: 1800, y: 2600, r: 100 };
    const nightCops = [
      // Two flankers slightly ahead of the Suntide and out in the next
      // lane, holding formation. No tail unit: one that close to the
      // camera fills the frame with its body. Both run at the Suntide's
      // top speed so the chase holds its shape for the shot.
      { x: 1530, y: 1945, speed: 330, formation: true },
      { x: 1510, y: 2055, speed: 330, formation: true },
    ];
    nightCops.forEach((s, i) => {
      const cop = createCar(s.x, s.y, 0, { name: 'Interceptor', w: 48, h: 22, topSpeed: 540, color: '#1a1a22' }, 'cop');
      cop.speed = s.speed;
      cop.formation = s.formation;
      cop.lightsT = i * 0.5;
      cop.callsign = ['AZURA-07', 'AZURA-31', 'AZURA-44'][i];
      cop.role = i === 0 ? 'RAMMING' : 'PURSUIT';
      state.cars.push(cop);
    });
    // No fresh spawns during the shot: the staged units, the roadblock
    // and the helicopter are the whole chase.
    state.police.spawnCd = 30;
    // Push the roadblock further ahead so it is still in frame when the
    // shot is taken, instead of already behind the car.
    const rb = state.police.roadblocks[0];
    if (rb) {
      rb.x = 2700;
      rb.y = 2000;
      if (rb.car) {
        rb.car.x = 2660;
        rb.car.y = 2040;
      }
    }
    state.dialogue = { person: 'duarte', name: 'CHIEF DUARTE', role: 'AZURA PD', line: 'All units, the Vega boy is loose again. I want his car in the yard by sunset.', t: 0, life: 30 };
    state.mode = 'play';
  } else if (name === 'start') {
    state.mode = 'title';
  }
}

if (shot) applyShot(state, shot);
if (params.get('t')) {
  state.dayT = Math.max(0, Math.min(1, Number(params.get('t'))));
  state.dayLocked = true;
}

function startNewGame() {
  const fresh = createPlayer(1900, 1280);
  fresh.mesh = state.player.mesh;
  state.player = fresh;
  state.missions = createMissions();
  state.police = createPolice();
  state.crew = createCrew();
  state.dialogue = null;
  state.duarteSaid = false;
  state.bullets = [];
  state.fx = [];
  state.mode = 'play';
  state.modeT = 0;
}

function continueGame() {
  const data = state.saveData;
  if (data) applySave(state, data);
  state.mode = 'play';
  state.modeT = 0;
}

function respawn() {
  const p = state.player;
  p.health = 100;
  p.armor = 0;
  p.onFoot = true;
  p.car = null;
  p.x = 1900;
  p.y = 1280;
  p.money = Math.max(0, p.money - 200);
  state.police = createPolice();
  state.cars = state.cars.filter((c) => c.kind !== 'cop');
  state.mode = 'play';
  state.modeT = 0;
}

function update(dt) {
  const input = state.input;
  state.time += dt;
  if (!state.dayLocked) {
    state.dayT = (state.dayT + dt / 420) % 1;
  }
  state.marker = nextMissionMarker(state);

  if (state.mode === 'title') {
    // The camera drifts in a slow orbit over downtown behind the title.
    const a = state.time * 0.07;
    env.camera.position.set(1800 + Math.cos(a) * 620, 260, 1400 + Math.sin(a) * 620);
    env.camera.lookAt(1800, 20, 1400);
    if (wasPressed(input, 'Enter')) {
      ensureAudio(state.audio);
      startNewGame();
    } else if (wasPressed(input, 'c') && state.saveData) {
      ensureAudio(state.audio);
      continueGame();
    }
    return;
  }

  if (state.mode === 'paused') {
    if (wasPressed(input, 'p', 'Escape')) state.mode = 'play';
    return;
  }

  if (state.mode === 'busted' || state.mode === 'wasted') {
    state.modeT += dt;
    if (wasPressed(input, 'Enter') && state.modeT > 0.6) respawn();
    return;
  }

  // --- play ---
  if (wasPressed(input, 'p', 'Escape')) {
    state.mode = 'paused';
    return;
  }
  if (wasPressed(input, 'm')) {
    ensureAudio(state.audio);
    toggleMute(state.audio);
  }
  if (wasPressed(input, 'q')) {
    ensureAudio(state.audio);
    const name = nextStation(state.audio);
    state.fx.push({ kind: 'text', x: state.player.x, y: state.player.y - 40, text: name, t: 0, life: 1.4 });
  }
  if (wasPressed(input, 'z')) useAbility(state, 'jono');
  if (wasPressed(input, 'x')) useAbility(state, 'mara');
  if (wasPressed(input, 'c')) useAbility(state, 'kira');
  if (input.mousePressed || input.down[' ']) ensureAudio(state.audio);
  if (wasPressed(input, 'e')) {
    if (state.player.onFoot) {
      if (tryCarjack(state)) {
        if (state.police.wanted === 0 && state.rng() < 0.5) addWanted(state, 1);
        if (state.audio) sfx(state.audio, 'pickup');
      }
    } else {
      exitCar(state);
    }
  }
  if (wasPressed(input, 'f')) tryPunch(state);
  if (input.mouseDown || input.mousePressed) tryShoot(state);

  const p = state.player;
  if (p.onFoot) updatePlayerOnFoot(state, dt);
  else updatePlayerDriving(state, dt);

  updateTraffic(state, dt);
  resolveCarBumps(state);
  updatePeds(state, dt);
  updatePolice(state, dt);
  updateMissions(state, dt);
  updateBullets(state, dt);
  updatePickups(state);
  updateCrew(state, dt);
  updateEffects(state, dt);
  maybeTaunt(state);

  // Slow health regen out of trouble.
  if (p.hurtCd <= 0 && p.health > 0 && p.health < 100) healPlayer(state, 1.5 * dt);

  // Radio and engine follow the game.
  if (state.audio.started) {
    updateRadio(state.audio, dt);
    const speedNorm = p.onFoot ? 0 : Math.abs(p.car.speed) / (p.car.topSpeed || 520);
    setEngine(state.audio, speedNorm, !p.onFoot);
    setSiren(state.audio, state.police.wanted);
  }
}

function render(dt) {
  // Daylight first: the sun, sky and lamp glow follow the clock.
  const lampGlow = updateDaylight(env, state.dayT);
  setCarLights(lampGlow);
  for (const m of state.cityMeshes.windowMats) m.emissiveIntensity = lampGlow * 0.85;
  for (const m of state.cityMeshes.lampHeads) m.emissiveIntensity = lampGlow * 2.2;

  // The chase camera follows play; the title screen keeps its own orbit.
  if (state.mode !== 'title') updateCamera(env, state, dt);
  ensureCarMeshes(env.scene, state);
  pruneCarMeshes(env.scene, state);
  syncCarMeshes(state, state.time);
  syncPlayerMesh(state.player);
  ensurePedMeshes(env.scene, state);
  syncPedMeshes(state);
  prunePedMeshes(env.scene, state);
  syncPoliceMeshes(env.scene, state, state.time);
  syncBulletMeshes(env.scene, state);
  syncPickupMeshes(env.scene, state, state.time);
  syncEffectMeshes(env.scene, state, state.time);

  env.renderer.render(env.scene, env.camera);
  updateHud(hud, state);
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (window.__azura.freezeRaf) {
    requestAnimationFrame(frame);
    return;
  }
  try {
    update(dt);
    render(dt);
  } catch (e) {
    // One bad frame must never freeze the game: log it and keep going.
    if (typeof console !== 'undefined') console.error(e);
  }
  endFrame(state.input);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
