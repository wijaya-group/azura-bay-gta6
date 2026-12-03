// Rio Vega, the player: on foot and behind the wheel. On foot he turns
// with A/D and walks with W (the chase camera sits behind his heading, so
// forward is always away from the camera); in a car he drives it. E near a
// car steals it, E while driving slow steps out. Cars are plain objects
// shared with cars.js. One world unit is about ten centimetres: Rio stands
// about 17 units tall, a car is 48 long.

import { clamp } from './random.js';
import { resolveCollision, inWater, WORLD_W, WORLD_H } from './city.js';
import { yawFromAngle } from './render.js';

export function createPlayer(x, y) {
  return {
    name: 'Rio Vega',
    x,
    y,
    angle: -Math.PI / 2,
    onFoot: true,
    car: null,
    health: 100,
    armor: 0,
    money: 250,
    respect: 0,
    ammo: 24,
    punchCd: 0,
    shootCd: 0,
    hurtCd: 0,
    run: false,
    moveSpeed: 0,
    walkPhase: 0,
    mesh: null,
  };
}

// Rio's figure: a low-poly driver — teal jacket, dark jeans, skin head with
// dark hair. Legs swing with the walk phase; the whole group turns to face
// his heading. Built once and repositioned every frame.
export function createPlayerMesh() {
  const g = new THREE.Group();
  const jacket = new THREE.MeshLambertMaterial({ color: 0x2a7a7a });
  const jeans = new THREE.MeshLambertMaterial({ color: 0x2a2a3a });
  const skin = new THREE.MeshLambertMaterial({ color: 0xd8a070 });
  const hair = new THREE.MeshLambertMaterial({ color: 0x1a1a1a });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(6, 7, 3.4), jacket);
  torso.position.y = 10.5;
  g.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(2.6, 10, 8), skin);
  head.position.y = 16;
  g.add(head);
  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(2.7, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2.2), hair);
  hairCap.position.y = 16.4;
  g.add(hairCap);
  const armL = new THREE.Mesh(new THREE.BoxGeometry(1.8, 6, 1.8), jacket);
  armL.position.set(-4, 10.5, 0);
  g.add(armL);
  const armR = new THREE.Mesh(new THREE.BoxGeometry(1.8, 6, 1.8), jacket);
  armR.position.set(4, 10.5, 0);
  g.add(armR);
  const legL = new THREE.Mesh(new THREE.BoxGeometry(2.2, 7, 2.2), jeans);
  legL.position.set(-1.7, 3.5, 0);
  g.add(legL);
  const legR = new THREE.Mesh(new THREE.BoxGeometry(2.2, 7, 2.2), jeans);
  legR.position.set(1.7, 3.5, 0);
  g.add(legR);
  g.userData = { legL, legR, armL, armR };
  return g;
}

export function syncPlayerMesh(p) {
  if (!p.mesh) return;
  p.mesh.visible = p.onFoot;
  if (!p.onFoot) return;
  p.mesh.position.set(p.x, 0, p.y);
  p.mesh.rotation.y = yawFromAngle(p.angle);
  const swing = p.run ? 0.85 : 0.55;
  const ph = p.walkPhase;
  p.mesh.userData.legL.rotation.x = Math.sin(ph) * swing;
  p.mesh.userData.legR.rotation.x = -Math.sin(ph) * swing;
  p.mesh.userData.armL.rotation.x = -Math.sin(ph) * swing * 0.7;
  p.mesh.userData.armR.rotation.x = Math.sin(ph) * swing * 0.7;
}

export function updatePlayerOnFoot(state, dt) {
  const p = state.player;
  const input = state.input;
  const turn = ((input.down.a || input.down.ArrowLeft) ? 1 : 0)
    - ((input.down.d || input.down.ArrowRight) ? 1 : 0);
  const fwd = ((input.down.w || input.down.ArrowUp) ? 1 : 0)
    - ((input.down.s || input.down.ArrowDown) ? 1 : 0);
  p.angle += turn * 3.4 * dt;
  const run = !!input.down.Shift;
  const speed = run ? 260 : 150;
  p.run = run && fwd !== 0;
  p.moveSpeed = fwd !== 0 ? speed : 0;
  if (fwd !== 0) {
    p.x += Math.cos(p.angle) * speed * fwd * dt;
    p.y += Math.sin(p.angle) * speed * fwd * dt;
    p.walkPhase += dt * (run ? 13 : 9);
  }
  p.x = clamp(p.x, 24, WORLD_W - 24);
  p.y = clamp(p.y, 24, WORLD_H - 24);
  if (inWater(p.x, p.y)) {
    p.y = Math.min(p.y, 2698);
    if (p.x > 3338) p.x = 3338;
  }
  resolveCollision(state.city, p, 14);
  p.punchCd = Math.max(0, p.punchCd - dt);
  p.shootCd = Math.max(0, p.shootCd - dt);
  p.hurtCd = Math.max(0, p.hurtCd - dt);
}

// Find the nearest stealable car within reach of the player.
export function nearestCar(state, maxDist) {
  const p = state.player;
  let best = null;
  let bestD = maxDist * maxDist;
  for (const c of state.cars) {
    if (c.kind === 'cop') continue;
    const dx = c.x - p.x;
    const dy = c.y - p.y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}

export function tryCarjack(state) {
  const p = state.player;
  if (!p.onFoot) return false;
  const car = nearestCar(state, 64);
  if (!car) return false;
  p.onFoot = false;
  p.car = car;
  car.kind = 'player';
  car.driver = true;
  car.speed = 0;
  if (car.ped) {
    car.ped.fleeing = true;
    car.ped = null;
  }
  state.fx.push({ kind: 'text', x: p.x, y: p.y - 30, text: 'CAR JACKED', t: 0, life: 1.2 });
  return true;
}

export function exitCar(state) {
  const p = state.player;
  if (p.onFoot || !p.car) return;
  if (Math.abs(p.car.speed) > 60) return;
  const car = p.car;
  car.kind = 'parked';
  car.driver = false;
  p.x = car.x + Math.cos(car.angle + Math.PI / 2) * 34;
  p.y = car.y + Math.sin(car.angle + Math.PI / 2) * 34;
  p.onFoot = true;
  p.car = null;
}

// Driving: arcade handling. W accelerates, S brakes and reverses, A/D steer
// (stronger at speed, weaker at a crawl), Space is the handbrake.
export function updatePlayerDriving(state, dt) {
  const p = state.player;
  const car = p.car;
  if (!car) return;
  const input = state.input;
  const forward = (input.down.w || input.down.ArrowUp || state.cruise) ? 1 : 0;
  const brake = (input.down.s || input.down.ArrowDown) ? 1 : 0;
  const steer = ((input.down.a || input.down.ArrowLeft) ? -1 : 0)
    + ((input.down.d || input.down.ArrowRight) ? 1 : 0);
  const handbrake = !!input.down[' '];

  const topSpeed = car.topSpeed || 520;
  if (forward) car.speed += 340 * dt;
  if (brake) {
    car.speed -= car.speed > 20 ? 520 * dt : 200 * dt;
  }
  if (!forward && !brake) car.speed -= Math.sign(car.speed) * 90 * dt;
  if (handbrake) car.speed -= Math.sign(car.speed) * 420 * dt;
  if (Math.abs(car.speed) < 4 && !forward && !brake) car.speed = 0;
  car.speed = clamp(car.speed, -160, topSpeed);

  const grip = handbrake ? 0.35 : 1;
  const turnRate = 2.4 * clamp(Math.abs(car.speed) / 220, 0.25, 1) * grip;
  car.angle += steer * turnRate * Math.sign(car.speed) * dt;

  const nx = car.x + Math.cos(car.angle) * car.speed * dt;
  const ny = car.y + Math.sin(car.angle) * car.speed * dt;
  const before = { x: car.x, y: car.y };
  car.x = nx;
  car.y = ny;
  car.x = clamp(car.x, 24, WORLD_W - 24);
  car.y = clamp(car.y, 24, WORLD_H - 24);
  if (resolveCollision(state.city, car, 20)) {
    // A hard hit: lose speed, spark, and take a little damage at pace.
    if (Math.abs(car.speed) > 240) {
      state.fx.push({ kind: 'spark', x: car.x, y: car.y, t: 0, life: 0.35 });
      damagePlayer(state, 4);
    }
    car.speed *= 0.45;
  }
  if (inWater(car.x, car.y)) {
    car.x = before.x;
    car.y = before.y;
    car.speed *= -0.3;
  }
  p.x = car.x;
  p.y = car.y;
  p.angle = car.angle;
  // Skid marks when the handbrake is down at speed.
  if (handbrake && Math.abs(car.speed) > 160) {
    state.skids.push({ x: car.x, y: car.y, angle: car.angle, t: 0 });
    if (state.skids.length > 220) state.skids.shift();
  }
  p.punchCd = Math.max(0, p.punchCd - dt);
  p.shootCd = Math.max(0, p.shootCd - dt);
  p.hurtCd = Math.max(0, p.hurtCd - dt);
}

export function damagePlayer(state, amount) {
  const p = state.player;
  if (p.hurtCd > 0) return;
  p.hurtCd = 0.35;
  let left = amount;
  if (p.armor > 0) {
    const absorbed = Math.min(p.armor, left);
    p.armor -= absorbed;
    left -= absorbed;
  }
  p.health -= left;
  if (p.health <= 0) {
    p.health = 0;
    state.mode = 'wasted';
    state.modeT = 0;
  }
}

export function healPlayer(state, amount) {
  const p = state.player;
  p.health = Math.min(100, p.health + amount);
}

export function playerSpeedKmh(state) {
  const p = state.player;
  if (p.onFoot) return Math.round((p.moveSpeed || 0) * 0.32);
  return Math.round(Math.abs(p.car.speed) * 0.32);
}
