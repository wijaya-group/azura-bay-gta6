// Pedestrians for AZURA BAY 3D: they stroll the sidewalks, cross at
// junctions, and run when a gun goes off or a siren comes close. A few are
// mission guards, who stand their ground and shoot back. Each walker gets a
// small low-poly figure — shirt and trousers in their own colours, legs that
// swing as they walk.

import { makeRng, pick, range, clamp } from './random.js';
import { AVENUES, STREETS, ROAD_W, resolveCollision, nearestRoadCentre, inWater } from './city.js';
import { yawFromAngle } from './render.js';

const SHIRTS = ['#e85a5a', '#5a8ae8', '#e8c83a', '#5ac85a', '#c85ac8', '#e8e8e8', '#3a3a42', '#e88a3a'];
const PANTS = ['#2a2a3a', '#4a3a2a', '#3a4a5a', '#5a5a5a', '#2a3a2a'];

export function createPed(x, y, opts) {
  const o = opts || {};
  return {
    x, y,
    angle: o.angle || 0,
    speed: o.speed || 40,
    shirt: o.shirt || '#e85a5a',
    pants: o.pants || '#2a2a3a',
    kind: o.kind || 'walker',
    health: o.health || 30,
    fleeing: false,
    dead: false,
    deadT: 0,
    wanderT: 0,
    shootCd: 0,
    walkPhase: Math.random() * 6,
    guardPost: o.guardPost || null,
    mesh: null,
  };
}

export function spawnPeds(state, count) {
  const rng = makeRng(state.seed + 55);
  for (let i = 0; i < count; i += 1) {
    const vertical = rng() < 0.5;
    let x;
    let y;
    if (vertical) {
      const ax = AVENUES[Math.floor(rng() * AVENUES.length)];
      x = ax + (rng() < 0.5 ? -ROAD_W / 2 - 12 : ROAD_W / 2 + 12);
      y = 140 + rng() * 2400;
    } else {
      const sy = STREETS[Math.floor(rng() * STREETS.length)];
      x = 140 + rng() * 3300;
      y = sy + (rng() < 0.5 ? -ROAD_W / 2 - 12 : ROAD_W / 2 + 12);
    }
    const ped = createPed(x, y, {
      angle: rng() * Math.PI * 2,
      speed: range(rng, 28, 52),
      shirt: pick(rng, SHIRTS),
      pants: pick(rng, PANTS),
    });
    state.peds.push(ped);
  }
}

// A pedestrian near a gunshot or a siren starts running away from it.
export function scarePeds(state, x, y, radius) {
  for (const p of state.peds) {
    if (p.dead || p.kind === 'guard') continue;
    const dx = p.x - x;
    const dy = p.y - y;
    if (dx * dx + dy * dy < radius * radius) {
      p.fleeing = true;
      p.angle = Math.atan2(dy, dx);
      p.speed = 120;
    }
  }
}

// Keep a pedestrian off the road surface: if they wandered onto an
// avenue or a street, push them sideways to the nearest sidewalk band
// (between the road edge and the building line). Only used for staged
// screenshots — in normal play pedestrians may cross at junctions.
function pushOffRoad(p) {
  const edge = ROAD_W / 2 + 8;
  for (const ax of AVENUES) {
    if (Math.abs(p.x - ax) < ROAD_W / 2) {
      p.x = ax + (p.x >= ax ? edge : -edge);
    }
  }
  for (const sy of STREETS) {
    if (Math.abs(p.y - sy) < ROAD_W / 2) {
      p.y = sy + (p.y >= sy ? edge : -edge);
    }
  }
}

export function updatePeds(state, dt) {
  const rng = state.rng;
  const px = state.player.x;
  const py = state.player.y;
  for (const p of state.peds) {
    if (p.dead) continue;
    if (p.kind === 'guard') {
      updateGuard(state, p, dt);
      continue;
    }
    p.wanderT -= dt;
    if (p.wanderT <= 0) {
      p.wanderT = range(rng, 2, 6);
      if (p.fleeing) {
        p.angle = Math.atan2(p.y - py, p.x - px) + range(rng, -0.4, 0.4);
      } else {
        const near = nearestRoadCentre(p.x, p.y);
        const alongRoad = rng() < 0.7;
        if (alongRoad && near) {
          const vertical = Math.abs(near.x - p.x) < Math.abs(near.y - p.y);
          p.angle = vertical ? (rng() < 0.5 ? Math.PI / 2 : -Math.PI / 2) : (rng() < 0.5 ? 0 : Math.PI);
        } else {
          p.angle = rng() * Math.PI * 2;
        }
      }
    }
    const sp = p.fleeing ? 130 : p.speed;
    p.x += Math.cos(p.angle) * sp * dt;
    p.y += Math.sin(p.angle) * sp * dt;
    p.walkPhase += dt * (p.fleeing ? 13 : 8);
    p.x = clamp(p.x, 30, 3570);
    p.y = clamp(p.y, 30, 2690);
    if (inWater(p.x, p.y)) {
      p.angle += Math.PI;
      p.x += Math.cos(p.angle) * sp * dt * 2;
      p.y += Math.sin(p.angle) * sp * dt * 2;
    }
    resolveCollision(state.city, p, 10);
    // Staged frames keep the road clear: a walker who drifted onto the
    // asphalt during the shot steps back to the sidewalk.
    if (state.staged && p.kind !== 'guard') pushOffRoad(p);
    if (p.fleeing) {
      const dx = p.x - px;
      const dy = p.y - py;
      if (dx * dx + dy * dy > 500 * 500) {
        p.fleeing = false;
        p.speed = range(rng, 28, 52);
      }
    }
  }
  for (const p of state.peds) {
    if (p.dead) p.deadT = (p.deadT || 0) + dt;
  }
  state.peds = state.peds.filter((p) => !p.dead || p.deadT < 8);
}

// Guards hold their post and shoot at the player when he gets close.
function updateGuard(state, p, dt) {
  const px = state.player.x;
  const py = state.player.y;
  const dx = px - p.x;
  const dy = py - p.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  p.shootCd = Math.max(0, p.shootCd - dt);
  if (d < 420) {
    p.angle = Math.atan2(dy, dx);
    if (p.shootCd <= 0 && state.mode === 'play') {
      p.shootCd = 1.1;
      state.bullets.push({
        x: p.x + Math.cos(p.angle) * 16,
        y: p.y + Math.sin(p.angle) * 16,
        vx: Math.cos(p.angle) * 620,
        vy: Math.sin(p.angle) * 620,
        from: 'guard',
        life: 0.9,
      });
      state.fx.push({ kind: 'muzzle', x: p.x + Math.cos(p.angle) * 18, y: p.y + Math.sin(p.angle) * 18, t: 0, life: 0.08 });
    }
  } else if (p.guardPost) {
    const gx = p.guardPost.x - p.x;
    const gy = p.guardPost.y - p.y;
    const gd = Math.sqrt(gx * gx + gy * gy);
    if (gd > 12) {
      p.angle = Math.atan2(gy, gx);
      p.x += Math.cos(p.angle) * 46 * dt;
      p.y += Math.sin(p.angle) * 46 * dt;
    }
  }
}

// Drop a guard at a post (used by the heist mission).
export function spawnGuard(state, x, y) {
  const guard = createPed(x, y, {
    kind: 'guard',
    health: 60,
    shirt: '#22222a',
    pants: '#2a2a3a',
    guardPost: { x, y },
  });
  state.peds.push(guard);
  return guard;
}

// ---- 3D pedestrian meshes ------------------------------------------------
// One small figure per walker: torso, head, two legs that swing with the
// walk phase. Guards wear black and carry a visible pistol block.

const _skinMat = new THREE.MeshLambertMaterial({ color: 0xd8a070 });

export function buildPedMesh(ped) {
  const g = new THREE.Group();
  const shirt = new THREE.MeshLambertMaterial({ color: ped.shirt });
  const pants = new THREE.MeshLambertMaterial({ color: ped.pants });
  const torso = new THREE.Mesh(new THREE.BoxGeometry(5.4, 6.4, 3), shirt);
  torso.position.y = 10;
  g.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(2.4, 9, 7), _skinMat);
  head.position.y = 15.2;
  g.add(head);
  const legL = new THREE.Mesh(new THREE.BoxGeometry(2, 6.6, 2), pants);
  legL.position.set(-1.5, 3.3, 0);
  g.add(legL);
  const legR = new THREE.Mesh(new THREE.BoxGeometry(2, 6.6, 2), pants);
  legR.position.set(1.5, 3.3, 0);
  g.add(legR);
  if (ped.kind === 'guard') {
    const gun = new THREE.Mesh(new THREE.BoxGeometry(4.5, 1.2, 1.2), new THREE.MeshLambertMaterial({ color: 0x111111 }));
    gun.position.set(0, 11, 3.4);
    g.add(gun);
  }
  g.userData = { legL, legR, ped };
  ped.mesh = g;
  return g;
}

export function ensurePedMeshes(scene, state) {
  for (const ped of state.peds) {
    if (!ped.mesh) scene.add(buildPedMesh(ped));
  }
}

export function syncPedMeshes(state) {
  for (const ped of state.peds) {
    if (!ped.mesh) continue;
    if (ped.dead) {
      // The dead lie flat on the ground until they are cleared away.
      ped.mesh.position.set(ped.x, 1.2, ped.y);
      ped.mesh.rotation.set(-Math.PI / 2, 0, yawFromAngle(ped.angle));
      continue;
    }
    ped.mesh.position.set(ped.x, 0, ped.y);
    ped.mesh.rotation.set(0, yawFromAngle(ped.angle), 0);
    const swing = ped.fleeing ? 0.8 : 0.5;
    ped.mesh.userData.legL.rotation.x = Math.sin(ped.walkPhase) * swing;
    ped.mesh.userData.legR.rotation.x = -Math.sin(ped.walkPhase) * swing;
  }
}

// Remove meshes of peds that left the array (the dead, cleared after 8s).
export function prunePedMeshes(scene, state) {
  const alive = new Set(state.peds);
  for (const child of scene.children.slice()) {
    if (child.userData && child.userData.ped && !alive.has(child.userData.ped)) {
      scene.remove(child);
    }
  }
}
