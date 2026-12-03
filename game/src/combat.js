// Combat for AZURA BAY 3D: fists up close, a pistol at range. The pistol
// aims where the mouse points on the ground — a ray from the camera through
// the cursor — so shooting feels like the leaders' third-person aim. Bullets
// fly as glowing tracers; hitting a pedestrian is a crime.

import { clamp } from './random.js';
import { addWanted } from './police.js';
import { scarePeds } from './peds.js';
import { damagePlayer } from './player.js';
import { sfx } from './audio.js';
import { screenToGround } from './render.js';
import { mouseNdc } from './input.js';

export function aimAngle(state) {
  const p = state.player;
  const ndc = mouseNdc(state.input, state.view);
  const hit = screenToGround(state.env, ndc.x, ndc.y);
  if (!hit) return p.angle;
  return Math.atan2(hit.y - p.y, hit.x - p.x);
}

export function tryShoot(state) {
  const p = state.player;
  if (!p.onFoot) return;
  if (p.shootCd > 0 || p.ammo <= 0) return;
  p.shootCd = 0.22;
  p.ammo -= 1;
  const a = aimAngle(state);
  p.angle = a;
  state.bullets.push({
    x: p.x + Math.cos(a) * 18,
    y: p.y + Math.sin(a) * 18,
    vx: Math.cos(a) * 760,
    vy: Math.sin(a) * 760,
    from: 'player',
    life: 0.7,
    mesh: null,
  });
  state.fx.push({ kind: 'muzzle', x: p.x + Math.cos(a) * 20, y: p.y + Math.sin(a) * 20, t: 0, life: 0.07 });
  scarePeds(state, p.x, p.y, 320);
  if (state.audio) sfx(state.audio, 'shot');
}

export function tryPunch(state) {
  const p = state.player;
  if (!p.onFoot || p.punchCd > 0) return;
  p.punchCd = 0.45;
  const a = p.angle;
  const hx = p.x + Math.cos(a) * 30;
  const hy = p.y + Math.sin(a) * 30;
  let hit = false;
  for (const ped of state.peds) {
    if (ped.dead) continue;
    const dx = ped.x - hx;
    const dy = ped.y - hy;
    if (dx * dx + dy * dy < 34 * 34) {
      hurtPed(state, ped, 18, 'player');
      hit = true;
    }
  }
  if (hit && state.audio) sfx(state.audio, 'punch');
  state.fx.push({ kind: 'swing', x: hx, y: hy, angle: a, t: 0, life: 0.18 });
}

export function hurtPed(state, ped, amount, by) {
  ped.health -= amount;
  if (ped.health <= 0 && !ped.dead) {
    ped.dead = true;
    ped.deadT = 0;
    state.fx.push({ kind: 'text', x: ped.x, y: ped.y - 24, text: ped.kind === 'guard' ? 'GUARD DOWN' : 'DOWN', t: 0, life: 1 });
    if (by === 'player') {
      if (ped.kind === 'guard') {
        state.player.money += 150;
        state.fx.push({ kind: 'text', x: ped.x, y: ped.y - 44, text: '+$150', t: 0, life: 1.2 });
      } else {
        addWanted(state, 1);
      }
      scarePeds(state, ped.x, ped.y, 380);
    }
  }
}

export function updateBullets(state, dt) {
  const p = state.player;
  for (const b of state.bullets) {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.life -= dt;
    if (b.life <= 0) continue;
    if (b.from === 'player') {
      for (const ped of state.peds) {
        if (ped.dead) continue;
        const dx = ped.x - b.x;
        const dy = ped.y - b.y;
        if (dx * dx + dy * dy < 16 * 16) {
          hurtPed(state, ped, 34, 'player');
          b.life = 0;
          break;
        }
      }
      if (b.life > 0) {
        for (const c of state.cars) {
          if (c.kind !== 'cop') continue;
          const dx = c.x - b.x;
          const dy = c.y - b.y;
          if (dx * dx + dy * dy < 26 * 26) {
            addWanted(state, 1);
            b.life = 0;
            state.fx.push({ kind: 'spark', x: b.x, y: b.y, t: 0, life: 0.25 });
            break;
          }
        }
      }
    } else {
      const dx = p.x - b.x;
      const dy = p.y - b.y;
      const r = p.onFoot ? 16 : 26;
      if (dx * dx + dy * dy < r * r) {
        damagePlayer(state, 8);
        b.life = 0;
      }
    }
    if (b.life > 0) {
      const hit = state.city.buildings.some((bd) => (
        b.x > bd.x && b.x < bd.x + bd.w && b.y > bd.y && b.y < bd.y + bd.h
      ));
      if (hit) {
        b.life = 0;
        state.fx.push({ kind: 'spark', x: b.x, y: b.y, t: 0, life: 0.2 });
      }
    }
  }
  state.bullets = state.bullets.filter((b) => b.life > 0);
}

// Ammo and health pickups scattered around the city, as spinning 3D crates:
// olive for ammo, white with a red cross for health.
export function spawnPickups(state) {
  const rng = state.rng;
  const spots = [
    { x: 1900, y: 1280, kind: 'ammo' },
    { x: 640, y: 560, kind: 'health' },
    { x: 2740, y: 2000, kind: 'ammo' },
    { x: 1060, y: 2360, kind: 'health' },
    { x: 3160, y: 920, kind: 'ammo' },
    { x: 1480, y: 1640, kind: 'health' },
  ];
  for (const s of spots) {
    state.pickups.push({ x: s.x + (rng() * 40 - 20), y: s.y + (rng() * 40 - 20), kind: s.kind, taken: false, mesh: null });
  }
}

export function updatePickups(state) {
  const p = state.player;
  for (const pk of state.pickups) {
    if (pk.taken) continue;
    const dx = pk.x - p.x;
    const dy = pk.y - p.y;
    if (dx * dx + dy * dy < 30 * 30) {
      pk.taken = true;
      if (pk.kind === 'ammo') {
        p.ammo += 24;
        state.fx.push({ kind: 'text', x: p.x, y: p.y - 30, text: '+24 AMMO', t: 0, life: 1.2 });
      } else {
        p.health = clamp(p.health + 40, 0, 100);
        state.fx.push({ kind: 'text', x: p.x, y: p.y - 30, text: '+40 HEALTH', t: 0, life: 1.2 });
      }
      if (state.audio) sfx(state.audio, 'pickup');
    }
  }
}

// ---- 3D bullet and pickup meshes -----------------------------------------
const _tracerMat = new THREE.MeshBasicMaterial({ color: 0xffe97a });

export function syncBulletMeshes(scene, state) {
  for (const b of state.bullets) {
    if (!b.mesh) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(10, 1.6, 1.6), _tracerMat);
      m.userData.tracer = true;
      b.mesh = m;
      scene.add(m);
    }
    b.mesh.position.set(b.x, 12, b.y);
    b.mesh.rotation.y = -Math.atan2(b.vy, b.vx);
  }
  for (const child of scene.children.slice()) {
    if (child.userData && child.userData.tracer && !state.bullets.some((b) => b.mesh === child)) {
      scene.remove(child);
    }
  }
}

export function syncPickupMeshes(scene, state, time) {
  for (const pk of state.pickups) {
    if (pk.taken) {
      if (pk.mesh) {
        scene.remove(pk.mesh);
        pk.mesh = null;
      }
      continue;
    }
    if (!pk.mesh) {
      const g = new THREE.Group();
      g.userData.pickup = true;
      if (pk.kind === 'ammo') {
        const box = new THREE.Mesh(new THREE.BoxGeometry(12, 8, 12), new THREE.MeshLambertMaterial({ color: 0x5a7a2a }));
        box.position.y = 4;
        g.add(box);
      } else {
        const box = new THREE.Mesh(new THREE.BoxGeometry(12, 8, 12), new THREE.MeshLambertMaterial({ color: 0xf0f0f0 }));
        box.position.y = 4;
        g.add(box);
        const crossMat = new THREE.MeshBasicMaterial({ color: 0xc83226 });
        const c1 = new THREE.Mesh(new THREE.BoxGeometry(8, 2.4, 1.2), crossMat);
        c1.position.set(0, 4, 6.2);
        g.add(c1);
        const c2 = new THREE.Mesh(new THREE.BoxGeometry(2.4, 8, 1.2), crossMat);
        c2.position.set(0, 4, 6.2);
        g.add(c2);
      }
      pk.mesh = g;
      scene.add(g);
    }
    pk.mesh.position.set(pk.x, Math.sin(time * 2.4 + pk.x) * 2 + 2, pk.y);
    pk.mesh.rotation.y = time * 1.4;
  }
}
