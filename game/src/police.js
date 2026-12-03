// The Azura Bay police: a wanted level from 0 to 5 stars, patrol cars that
// chase the player, roadblocks from 3 stars, and a helicopter from 4 stars.
// Heat rises with crimes and cools when the player stays out of sight. Every
// pursuit unit has a callsign and a role, so the HUD's dispatch list can
// name them the way the leaders' screens do — AZURA-12 RAMMING, FALCON-1
// SPOTLIGHT, and so on.

import { makeRng, pick, clamp, angleLerp } from './random.js';
import { AVENUES, STREETS, randomRoadPoint, resolveCollision } from './city.js';
import { createCar } from './cars.js';
import { damagePlayer } from './player.js';
import { yawFromAngle } from './render.js';

const CALLSIGNS = ['AZURA-07', 'AZURA-12', 'AZURA-19', 'AZURA-23', 'AZURA-31', 'AZURA-44', 'AZURA-52', 'AZURA-68'];

export function createPolice() {
  return {
    wanted: 0,
    heat: 0,
    escapeT: 0,
    bustT: 0,
    heli: null,
    roadblocks: [],
    spawnCd: 0,
    sirenT: 0,
    nextSign: 0,
  };
}

export function addWanted(state, stars) {
  if (state.crew && state.crew.jamT > 0) return;
  const pol = state.police;
  pol.wanted = clamp(pol.wanted + stars, 0, 5);
  pol.heat = 1;
  pol.escapeT = 0;
  if (pol.wanted >= 4 && !pol.heli) {
    pol.heli = { x: state.player.x, y: state.player.y - 300, angle: 0, t: 0, mesh: null };
  }
  if (pol.wanted >= 3) {
    layRoadblock(state);
  }
}

// A roadblock ahead of the player, on the road he is travelling.
export function layRoadblock(state) {
  const pol = state.police;
  if (pol.roadblocks.length >= 3) return;
  const p = state.player;
  const ahead = 420;
  const bx = p.x + Math.cos(p.angle) * ahead;
  const by = p.y + Math.sin(p.angle) * ahead;
  const vertical = Math.abs(Math.cos(p.angle)) < 0.5;
  const block = {
    x: clamp(bx, 120, 3480),
    y: clamp(by, 120, 2680),
    angle: vertical ? 0 : Math.PI / 2,
    t: 0,
    mesh: null,
    car: null,
  };
  pol.roadblocks.push(block);
  // A patrol car holds the line beside the barrier.
  const hold = createCar(block.x - Math.cos(block.angle) * 40, block.y - Math.sin(block.angle) * 40, block.angle, { name: 'Interceptor', w: 48, h: 22, topSpeed: 540, color: '#1a1a22' }, 'cop');
  hold.speed = 0;
  hold.holding = true;
  hold.callsign = 'AZURA-RB';
  hold.role = 'ROADBLOCK';
  state.cars.push(hold);
  block.car = hold;
  state.fx.push({ kind: 'text', x: block.x, y: block.y - 40, text: 'ROADBLOCK', t: 0, life: 1.5 });
}

export function spawnCop(state) {
  const rng = state.rng;
  const p = randomRoadPoint(rng);
  const model = { name: 'Interceptor', w: 48, h: 22, topSpeed: 540, color: '#1a1a22' };
  const cop = createCar(p.x, p.y, 0, model, 'cop');
  cop.speed = 200;
  cop.lightsT = 0;
  cop.callsign = CALLSIGNS[state.police.nextSign % CALLSIGNS.length];
  state.police.nextSign += 1;
  cop.role = 'PURSUIT';
  state.cars.push(cop);
  return cop;
}

function copCount(state) {
  let n = 0;
  for (const c of state.cars) if (c.kind === 'cop') n += 1;
  return n;
}

function nearestCop(state) {
  const p = state.player;
  let best = null;
  let bestD = Infinity;
  for (const c of state.cars) {
    if (c.kind !== 'cop') continue;
    const d = (c.x - p.x) * (c.x - p.x) + (c.y - p.y) * (c.y - p.y);
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return { cop: best, dist: Math.sqrt(bestD) };
}

// The dispatch list for the HUD: the closest pursuit units, the heli, and
// the roadblocks, each with a role and a distance in metres.
export function dispatchList(state) {
  const p = state.player;
  const out = [];
  const cops = state.cars.filter((c) => c.kind === 'cop' && !c.holding);
  cops.sort((a, b) => {
    const da = (a.x - p.x) * (a.x - p.x) + (a.y - p.y) * (a.y - p.y);
    const db = (b.x - p.x) * (b.x - p.x) + (b.y - p.y) * (b.y - p.y);
    return da - db;
  });
  for (const c of cops.slice(0, 3)) {
    const d = Math.round(Math.sqrt((c.x - p.x) * (c.x - p.x) + (c.y - p.y) * (c.y - p.y)) / 10);
    out.push({ name: c.callsign || 'AZURA-00', role: c.role || 'PURSUIT', dist: d });
  }
  if (state.police.heli) {
    out.push({ name: 'FALCON-1', role: 'SPOTLIGHT', dist: 29 });
  }
  for (const b of state.police.roadblocks.slice(0, 2)) {
    const d = Math.round(Math.sqrt((b.x - p.x) * (b.x - p.x) + (b.y - p.y) * (b.y - p.y)) / 10);
    out.push({ name: 'AZURA-RB', role: 'ROADBLOCK', dist: d });
  }
  return out.slice(0, 5);
}

export function updatePolice(state, dt) {
  const pol = state.police;
  const p = state.player;
  pol.spawnCd = Math.max(0, pol.spawnCd - dt);
  pol.sirenT = Math.max(0, pol.sirenT - dt);

  const want = pol.wanted === 0 ? 0 : pol.wanted + 1;
  if (copCount(state) < want && pol.spawnCd <= 0) {
    spawnCop(state);
    pol.spawnCd = 1.6;
  }
  if (pol.wanted === 0) {
    for (const c of state.cars) {
      if (c.kind === 'cop') {
        c.kind = 'traffic';
        c.holding = false;
      }
    }
    pol.roadblocks = [];
    pol.heli = null;
  }

  const near = nearestCop(state);
  const jammed = state.crew && state.crew.jamT > 0;
  const seen = !jammed && near.cop && near.dist < 520;
  if (pol.wanted > 0 && !seen) {
    pol.escapeT += dt;
    if (pol.escapeT > 14) {
      pol.wanted -= 1;
      pol.escapeT = 0;
      state.fx.push({ kind: 'text', x: p.x, y: p.y - 40, text: 'HEAT DROPPING', t: 0, life: 1.2 });
      if (pol.wanted === 0) {
        state.fx.push({ kind: 'text', x: p.x, y: p.y - 64, text: 'YOU LOST THEM', t: 0, life: 1.6 });
      }
    }
  } else {
    pol.escapeT = 0;
  }

  // Pursuit: each cop steers down the roads toward the player and rams. The
  // closest cop is the rammer; the rest pursue, and one sometimes flanks.
  let rank = 0;
  const sorted = state.cars.filter((c) => c.kind === 'cop' && !c.holding);
  sorted.sort((a, b) => {
    const da = (a.x - p.x) * (a.x - p.x) + (a.y - p.y) * (a.y - p.y);
    const db = (b.x - p.x) * (b.x - p.x) + (b.y - p.y) * (b.y - p.y);
    return da - db;
  });
  for (const c of sorted) {
    c.role = rank === 0 ? 'RAMMING' : rank === 2 ? 'FLANKING' : 'PURSUIT';
    rank += 1;
  }
  for (const c of state.cars) {
    if (c.kind !== 'cop' || c.holding) continue;
    c.lightsT += dt;
    const dx = p.x - c.x;
    const dy = p.y - c.y;
    if (c.formation) {
      // Staged formation units hold their lane and speed — they drive
      // straight beside the player instead of converging on him, so a
      // staged chase keeps its shape for the shot.
      c.x += Math.cos(c.angle) * c.speed * dt;
      c.y += Math.sin(c.angle) * c.speed * dt;
      continue;
    }
    const wantAngle = Math.atan2(dy, dx);
    c.angle = angleLerp(c.angle, wantAngle, Math.min(1, dt * 2.2));
    const target = p.onFoot ? 300 : 470;
    if (c.speed < target) c.speed += 300 * dt;
    else if (c.speed > target) c.speed -= 200 * dt;
    c.x += Math.cos(c.angle) * c.speed * dt;
    c.y += Math.sin(c.angle) * c.speed * dt;
    if (resolveCollision(state.city, c, 20)) c.speed *= 0.6;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < 46) {
      if (p.onFoot) {
        p.x += (dx / (d || 1)) * 26;
        p.y += (dy / (d || 1)) * 26;
      } else if (p.car) {
        p.car.x += (dx / (d || 1)) * 12;
        p.car.y += (dy / (d || 1)) * 12;
        // Only the designated rammer bleeds the player's speed, and only
        // once per half second — three cops ramming every frame would pin
        // the car to a standstill in a second, which is no fun to play.
        c.ramCd = Math.max(0, (c.ramCd || 0) - dt);
        if (c.role === 'RAMMING' && c.ramCd <= 0) {
          c.ramCd = 0.5;
          p.car.speed *= 0.97;
          if (p.car.condition > 0) p.car.condition = Math.max(0, p.car.condition - 2);
        }
      }
      if (state.mode === 'play') damagePlayer(state, 6);
      c.speed *= 0.5;
    }
    if (p.onFoot && d < 60 && !p.run) {
      pol.bustT += dt;
      if (pol.bustT > 1.6) {
        state.mode = 'busted';
        state.modeT = 0;
      }
    } else {
      pol.bustT = Math.max(0, pol.bustT - dt * 2);
    }
  }

  for (const b of pol.roadblocks) b.t += dt;
  pol.roadblocks = pol.roadblocks.filter((b) => b.t < 26);

  if (pol.heli) {
    const h = pol.heli;
    h.t += dt;
    // A parked heli stays where the staging put it: the orbit would
    // sweep it out of the camera's view, so a fixed heli skips the
    // orbit entirely. Normal play never sets fixed.
    // A parked heli rides a fixed offset ahead of the player: the player
    // drives on during the shot, so an absolute spot would fall behind
    // the camera within a second. The orbit keeps tracking the player
    // the same way in normal play.
    if (h.fixed) {
      h.x = p.x + 170;
      h.y = p.y + 10;
    } else {
      h.angle += dt * 0.9;
      const r = 190;
      h.x = p.x + Math.cos(h.angle) * r;
      h.y = p.y + Math.sin(h.angle) * r - 60;
    }
    if (pol.wanted < 4) pol.heli = null;
  }
}

export function policeNearPlayer(state, radius) {
  const p = state.player;
  for (const c of state.cars) {
    if (c.kind !== 'cop') continue;
    const dx = c.x - p.x;
    const dy = c.y - p.y;
    if (dx * dx + dy * dy < radius * radius) return true;
  }
  return false;
}

// ---- 3D police meshes ----------------------------------------------------
// The helicopter: body, tail, spinning main rotor, and a searchlight cone
// that pins the player, plus one spotlight so the ground under it glows.
// Roadblocks: striped barriers across the road.

export function buildHeliMesh() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshLambertMaterial({ color: 0x2a3a55 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(26, 9, 12), bodyMat);
  body.position.y = 0;
  g.add(body);
  const nose = new THREE.Mesh(new THREE.BoxGeometry(10, 7, 10), new THREE.MeshLambertMaterial({ color: 0x1a2a44 }));
  nose.position.set(15, -1, 0);
  g.add(nose);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(18, 4, 4), bodyMat);
  tail.position.set(-20, 1, 0);
  g.add(tail);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(8, 5, 10), new THREE.MeshLambertMaterial({ color: 0x0e1a2a }));
  glass.position.set(13, 2, 0);
  g.add(glass);
  const rotorMat = new THREE.MeshLambertMaterial({ color: 0x111111 });
  const rotor = new THREE.Group();
  const blade1 = new THREE.Mesh(new THREE.BoxGeometry(44, 1, 2.4), rotorMat);
  rotor.add(blade1);
  const blade2 = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1, 44), rotorMat);
  rotor.add(blade2);
  rotor.position.y = 7;
  g.add(rotor);
  const skid = new THREE.Mesh(new THREE.BoxGeometry(20, 1.4, 14), rotorMat);
  skid.position.y = -6;
  g.add(skid);
  // The searchlight cone, hanging below the heli toward the ground: the
  // cone's apex sits at the heli and its base opens onto the street.
  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(26, 130, 16, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }),
  );
  cone.position.y = -68;
  g.add(cone);
  const spot = new THREE.SpotLight(0xffe9a0, 2.2, 420, 0.32, 0.5, 1.2);
  spot.position.set(0, -4, 0);
  g.add(spot);
  g.userData = { rotor, spot };
  return g;
}

export function buildRoadblockMesh() {
  const g = new THREE.Group();
  g.userData.roadblock = true;
  const stripe = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const red = new THREE.MeshLambertMaterial({ color: 0xc83226 });
  for (let i = 0; i < 5; i += 1) {
    const seg = new THREE.Mesh(new THREE.BoxGeometry(14, 7, 3), i % 2 ? red : stripe);
    seg.position.set(-28 + i * 14, 3.5, 0);
    g.add(seg);
  }
  const legL = new THREE.Mesh(new THREE.BoxGeometry(3, 7, 3), red);
  legL.position.set(-30, 3.5, 0);
  g.add(legL);
  const legR = new THREE.Mesh(new THREE.BoxGeometry(3, 7, 3), red);
  legR.position.set(30, 3.5, 0);
  g.add(legR);
  return g;
}

export function syncPoliceMeshes(scene, state, time) {
  const pol = state.police;
  // Helicopter: one mesh tracked on the police object, so it can be removed
  // the moment the heat drops below four stars.
  if (pol.heli) {
    if (!pol.heliMesh) {
      pol.heliMesh = buildHeliMesh();
      pol.heliMesh.userData.spot.target = new THREE.Object3D();
      scene.add(pol.heliMesh.userData.spot.target);
      scene.add(pol.heliMesh);
    }
    const h = pol.heli;
    // A parked heli flies at its staged altitude; the orbit flies at 130.
    pol.heliMesh.position.set(h.x, h.alt || 130, h.y);
    // Level flight, nose toward the player; the rotor spins; the spotlight
    // tracks the player on the ground.
    const p = state.player;
    pol.heliMesh.rotation.y = yawFromAngle(Math.atan2(p.y - h.y, p.x - h.x));
    pol.heliMesh.userData.rotor.rotation.y = time * 22;
    pol.heliMesh.userData.spot.target.position.set(p.x, 0, p.y);
  } else if (pol.heliMesh) {
    scene.remove(pol.heliMesh.userData.spot.target);
    scene.remove(pol.heliMesh);
    pol.heliMesh = null;
  }
  // Roadblock barriers.
  for (const b of pol.roadblocks) {
    if (!b.mesh) {
      b.mesh = buildRoadblockMesh();
      scene.add(b.mesh);
    }
    b.mesh.position.set(b.x, 0, b.y);
    b.mesh.rotation.y = yawFromAngle(b.angle);
  }
  // Drop meshes of roadblocks that aged out or were cleared.
  for (const child of scene.children.slice()) {
    if (child.userData && child.userData.roadblock && !pol.roadblocks.some((b) => b.mesh === child)) {
      scene.remove(child);
    }
  }
}
