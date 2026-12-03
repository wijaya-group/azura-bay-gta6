// AZURA BAY's map: a road grid over a coastal city, built from one seed so
// every run sees the same streets, blocks and buildings. Districts: North
// Hills (houses), Downtown (towers), Portside (warehouses), Marina (docks)
// and the Beachfront (sand, palms and water) along the south shore. The 3D
// meshes are built from this same layout — instanced boxes for the buildings
// so the whole city costs a handful of draw calls.

import { makeRng, pick, range, intIn, chance } from './random.js';

export const WORLD_W = 3600;
export const WORLD_H = 2800;
export const ROAD_W = 76;

export const AVENUES = [220, 640, 1060, 1480, 1900, 2320, 2740, 3160];
export const STREETS = [200, 560, 920, 1280, 1640, 2000, 2360];

const TOWER_COLORS = ['#6a6a8f', '#8f7a6a', '#5a7a8f', '#9a8a7a', '#756a95'];
const HOUSE_COLORS = ['#b08a6a', '#a07a5a', '#c09a72', '#8a7a68', '#b5907a'];
const SHED_COLORS = ['#7a7a72', '#8a7a6a', '#6a726a', '#93826a'];
const DOCK_COLORS = ['#5a7a8a', '#6a8a9a', '#4a6a7a'];

export function districtAt(x, y) {
  if (y > 2440) return 'beach';
  if (x > 3260) return 'marina';
  if (x < 480) return 'port';
  if (x > 1200 && x < 2400 && y > 700 && y < 1900) return 'downtown';
  if (y < 480) return 'hills';
  return 'residential';
}

export function isOnRoad(x, y) {
  for (const ax of AVENUES) {
    if (Math.abs(x - ax) < ROAD_W / 2) return true;
  }
  for (const sy of STREETS) {
    if (Math.abs(y - sy) < ROAD_W / 2) return true;
  }
  return false;
}

export function buildCity(seed) {
  const rng = makeRng(seed);
  const buildings = [];
  const palms = [];
  const lamps = [];
  const containers = [];

  for (let i = 0; i < AVENUES.length - 1; i += 1) {
    for (let j = 0; j < STREETS.length - 1; j += 1) {
      const bx0 = AVENUES[i] + ROAD_W / 2 + 14;
      const by0 = STREETS[j] + ROAD_W / 2 + 14;
      const bx1 = AVENUES[i + 1] - ROAD_W / 2 - 14;
      const by1 = STREETS[j + 1] - ROAD_W / 2 - 14;
      const cx = (bx0 + bx1) / 2;
      const cy = (by0 + by1) / 2;
      const district = districtAt(cx, cy);
      if (district === 'beach' || district === 'marina') continue;
      const count = district === 'downtown' ? intIn(rng, 2, 4) : intIn(rng, 1, 3);
      for (let n = 0; n < count; n += 1) {
        const w = range(rng, 70, Math.min(150, (bx1 - bx0) / 2));
        const h = range(rng, 60, Math.min(130, (by1 - by0) / 2));
        const x = range(rng, bx0, bx1 - w);
        const y = range(rng, by0, by1 - h);
        let color = pick(rng, HOUSE_COLORS);
        let height = range(rng, 16, 36);
        if (district === 'downtown') {
          color = pick(rng, TOWER_COLORS);
          height = range(rng, 120, 260);
        } else if (district === 'port') {
          color = pick(rng, SHED_COLORS);
          height = range(rng, 18, 32);
        }
        buildings.push({ x, y, w, h, height, color, district });
      }
      if (chance(rng, district === 'beach' ? 0.9 : 0.35)) {
        palms.push({ x: bx0 + range(rng, 8, 30), y: by0 + range(rng, 8, 30) });
      }
      if (chance(rng, 0.3)) {
        palms.push({ x: bx1 - range(rng, 8, 30), y: by1 - range(rng, 8, 30) });
      }
    }
  }

  for (let x = 120; x < WORLD_W - 120; x += 90) {
    if (chance(rng, 0.7)) palms.push({ x: x + range(rng, -20, 20), y: range(rng, 2560, 2660) });
  }
  for (let y = 300; y < 2400; y += 130) {
    if (chance(rng, 0.5)) palms.push({ x: range(rng, 3220, 3280), y });
  }

  for (const ax of AVENUES) {
    for (const sy of STREETS) {
      lamps.push({ x: ax + ROAD_W / 2 - 8, y: sy - ROAD_W / 2 + 8 });
    }
  }

  for (let i = 0; i < 14; i += 1) {
    containers.push({
      x: range(rng, 90, 380),
      y: range(rng, 300, 2200),
      w: 86,
      h: 30,
      color: pick(rng, ['#a05a3a', '#3a6a8a', '#5a7a3a', '#8a6a2a']),
    });
  }

  return { buildings, palms, lamps, containers, seed };
}

export function buildingHit(city, x, y, r) {
  for (const b of city.buildings) {
    if (x + r > b.x && x - r < b.x + b.w && y + r > b.y && y - r < b.y + b.h) {
      return b;
    }
  }
  for (const c of city.containers) {
    if (x + r > c.x && x - r < c.x + c.w && y + r > c.y && y - r < c.y + c.h) {
      return c;
    }
  }
  return null;
}

export function resolveCollision(city, p, r) {
  const b = buildingHit(city, p.x, p.y, r);
  if (!b) return false;
  const left = p.x + r - b.x;
  const right = b.x + b.w + r - p.x;
  const top = p.y + r - b.y;
  const bottom = b.y + b.h + r - p.y;
  const m = Math.min(left, right, top, bottom);
  if (m === left) p.x = b.x - r;
  else if (m === right) p.x = b.x + b.w + r;
  else if (m === top) p.y = b.y - r;
  else p.y = b.y + b.h + r;
  return true;
}

export function inWater(x, y) {
  return y > 2700 || x > 3340;
}

export function onSand(x, y) {
  return y > 2540 && y <= 2700;
}

export function randomRoadPoint(rng) {
  if (rng() < 0.5) {
    const ax = AVENUES[Math.floor(rng() * AVENUES.length)];
    return { x: ax + (rng() < 0.5 ? -18 : 18), y: 120 + rng() * (WORLD_H - 240) };
  }
  const sy = STREETS[Math.floor(rng() * STREETS.length)];
  return { x: 120 + rng() * (WORLD_W - 240), y: sy + (rng() < 0.5 ? -18 : 18) };
}

export function nearestRoadCentre(x, y) {
  let best = null;
  let bestD = Infinity;
  for (const ax of AVENUES) {
    const d = Math.abs(x - ax);
    if (d < bestD) { bestD = d; best = { x: ax, y }; }
  }
  for (const sy of STREETS) {
    const d = Math.abs(y - sy);
    if (d < bestD) { bestD = d; best = { x, y: sy }; }
  }
  return best;
}

// ---- 3D meshes -----------------------------------------------------------

// Merge a few small geometries into one (for the palm fronds), so the whole
// city stays a handful of draw calls. Positions, normals and uvs are
// concatenated; all inputs must be non-indexed or indexed alike — these are
// plain PlaneGeometry pieces, all indexed, so index offsets are tracked.
export function mergeGeometries(list) {
  const pos = [];
  const nor = [];
  const uv = [];
  const idx = [];
  let base = 0;
  for (const g of list) {
    const p = g.attributes.position.array;
    const n = g.attributes.normal.array;
    const u = g.attributes.uv.array;
    const ix = g.index.array;
    for (let i = 0; i < p.length; i += 1) pos.push(p[i]);
    for (let i = 0; i < n.length; i += 1) nor.push(n[i]);
    for (let i = 0; i < u.length; i += 1) uv.push(u[i]);
    for (let i = 0; i < ix.length; i += 1) idx.push(ix[i] + base);
    base += p.length / 3;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setIndex(idx);
  return out;
}

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// The whole ground in one 2048x1600 painting: grass blocks tinted by
// district, asphalt roads with dashes and crosswalks, sidewalks, sand and
// the foam line where the beach meets the sea. Canvas pixel (cx, cy) maps
// to world (cx * 3600/2048, cy * 2800/1600).
function groundTexture(city) {
  const sx = 2048 / WORLD_W;
  const sy = 1600 / WORLD_H;
  return canvasTexture(2048, 1600, (g) => {
    g.fillStyle = '#5d7a42';
    g.fillRect(0, 0, 2048, 1600);
    // District tints on the blocks.
    for (let i = 0; i < AVENUES.length - 1; i += 1) {
      for (let j = 0; j < STREETS.length - 1; j += 1) {
        const x0 = AVENUES[i] * sx;
        const y0 = STREETS[j] * sy;
        const x1 = AVENUES[i + 1] * sx;
        const y1 = STREETS[j + 1] * sy;
        const cx = (x0 + x1) / 2 / sx;
        const cy = (y0 + y1) / 2 / sy;
        const d = districtAt(cx, cy);
        if (d === 'downtown') g.fillStyle = '#5a6a58';
        else if (d === 'hills') g.fillStyle = '#6a8548';
        else if (d === 'port') g.fillStyle = '#6a6a55';
        else if (d === 'marina') g.fillStyle = '#5a7050';
        else g.fillStyle = '#63824a';
        g.fillRect(x0, y0, x1 - x0, y1 - y0);
      }
    }
    // Beach sand and the foam line.
    g.fillStyle = '#dfc07a';
    g.fillRect(0, 2440 * sy, 2048, 260 * sy);
    g.fillStyle = '#efe0b0';
    g.fillRect(0, 2680 * sy, 2048, 20 * sy);
    // Sidewalks: pale borders along every road.
    g.fillStyle = '#8a8a80';
    for (const ax of AVENUES) {
      g.fillRect((ax - ROAD_W / 2 - 10) * sx, 0, (ROAD_W + 20) * sx, 1600);
    }
    for (const sy2 of STREETS) {
      g.fillRect(0, (sy2 - ROAD_W / 2 - 10) * sy, 2048, (ROAD_W + 20) * sy);
    }
    // Asphalt.
    g.fillStyle = '#26262e';
    for (const ax of AVENUES) {
      g.fillRect((ax - ROAD_W / 2) * sx, 0, ROAD_W * sx, 1600);
    }
    for (const sy2 of STREETS) {
      g.fillRect(0, (sy2 - ROAD_W / 2) * sy, 2048, ROAD_W * sy);
    }
    // Centre dashes.
    g.fillStyle = '#d8c860';
    for (const ax of AVENUES) {
      for (let y = 0; y < WORLD_H; y += 90) {
        g.fillRect((ax - 2) * sx, y * sy, 4 * sx, 42 * sy);
      }
    }
    for (const sy2 of STREETS) {
      for (let x = 0; x < WORLD_W; x += 90) {
        g.fillRect(x * sx, (sy2 - 2) * sy, 42 * sx, 4 * sy);
      }
    }
    // Crosswalks at every intersection.
    g.fillStyle = '#e8e8e8';
    for (const ax of AVENUES) {
      for (const sy2 of STREETS) {
        for (let k = -3; k <= 3; k += 1) {
          g.fillRect((ax + k * 12 - 4) * sx, (sy2 - ROAD_W / 2 + 6) * sy, 8 * sx, 14 * sy);
          g.fillRect((ax + k * 12 - 4) * sx, (sy2 + ROAD_W / 2 - 20) * sy, 8 * sx, 14 * sy);
        }
      }
    }
  });
}

// A building facade: base colour, a grid of dark windows, a roof lip. The
// emissive twin lights a random third of the windows warm, so the towers
// glow at dusk and night when the material's emissiveIntensity rises.
function facadeTextures(base, litRatio) {
  const rng = makeRng(1234 + base.length * 97 + Math.floor(litRatio * 100));
  const map = canvasTexture(128, 256, (g, w, h) => {
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,0.18)';
    g.fillRect(0, 0, w, 10);
    g.fillRect(0, h - 12, w, 12);
    for (let r = 0; r < 14; r += 1) {
      for (let c = 0; c < 6; c += 1) {
        g.fillStyle = '#1c2733';
        g.fillRect(8 + c * 19, 16 + r * 16, 12, 10);
      }
    }
  });
  const emissive = canvasTexture(128, 256, (g, w, h) => {
    g.fillStyle = '#000000';
    g.fillRect(0, 0, w, h);
    for (let r = 0; r < 14; r += 1) {
      for (let c = 0; c < 6; c += 1) {
        if (rng() < litRatio) {
          g.fillStyle = '#ffc860';
          g.fillRect(8 + c * 19, 16 + r * 16, 12, 10);
        }
      }
    }
  });
  return { map, emissive };
}

export function buildCityMeshes(scene, city) {
  const dummy = new THREE.Object3D();
  const out = { lampHeads: [], windowMats: [], sea: null, marker: null };

  // Ground.
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(WORLD_W, WORLD_H),
    new THREE.MeshLambertMaterial({ map: groundTexture(city) }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(WORLD_W / 2, 0, WORLD_H / 2);
  scene.add(ground);

  // Sea: south shore and the east marina water, one animated texture.
  const seaTex = canvasTexture(256, 256, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#2a6a9a');
    grad.addColorStop(1, '#1a4a7a');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,0.25)';
    g.lineWidth = 2;
    for (let i = 0; i < 8; i += 1) {
      g.beginPath();
      const y = 20 + i * 30;
      g.moveTo(0, y);
      for (let x = 0; x <= w; x += 16) g.lineTo(x, y + Math.sin(x * 0.09 + i) * 4);
      g.stroke();
    }
  });
  seaTex.wrapS = THREE.RepeatWrapping;
  seaTex.wrapT = THREE.RepeatWrapping;
  seaTex.repeat.set(6, 3);
  const seaMat = new THREE.MeshLambertMaterial({ map: seaTex });
  const seaSouth = new THREE.Mesh(new THREE.PlaneGeometry(4200, 1100), seaMat);
  seaSouth.rotation.x = -Math.PI / 2;
  seaSouth.position.set(1800, -0.5, 2700 + 550);
  scene.add(seaSouth);
  const seaEast = new THREE.Mesh(new THREE.PlaneGeometry(1100, 2800), seaMat);
  seaEast.rotation.x = -Math.PI / 2;
  seaEast.position.set(3340 + 550, -0.5, 1400);
  scene.add(seaEast);
  out.sea = seaTex;

  // Buildings, instanced by district material.
  const groups = { downtown: [], hills: [], port: [], residential: [] };
  for (const b of city.buildings) {
    const key = b.district === 'downtown' ? 'downtown' : b.district === 'port' ? 'port' : b.district === 'hills' ? 'hills' : 'residential';
    groups[key].push(b);
  }
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const facadeBase = { downtown: '#5f6a80', hills: '#a8886a', port: '#76766e', residential: '#8a7a68' };
  for (const key of Object.keys(groups)) {
    const list = groups[key];
    if (!list.length) continue;
    const tex = facadeTextures(facadeBase[key], key === 'downtown' ? 0.42 : 0.25);
    const mat = new THREE.MeshLambertMaterial({
      map: tex.map,
      emissive: 0xffffff,
      emissiveMap: tex.emissive,
      emissiveIntensity: 0,
    });
    out.windowMats.push(mat);
    const inst = new THREE.InstancedMesh(unitBox, mat, list.length);
    list.forEach((b, i) => {
      dummy.position.set(b.x + b.w / 2, b.height / 2, b.y + b.h / 2);
      dummy.scale.set(b.w, b.height, b.h);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    scene.add(inst);
  }

  // Rooftop boxes on the downtown towers.
  const towers = groups.downtown;
  if (towers.length) {
    const roof = new THREE.InstancedMesh(unitBox, new THREE.MeshLambertMaterial({ color: 0x3a3a44 }), towers.length);
    towers.forEach((b, i) => {
      dummy.position.set(b.x + b.w / 2, b.height + 3, b.y + b.h / 2);
      dummy.scale.set(Math.min(24, b.w * 0.4), 6, Math.min(24, b.h * 0.4));
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      roof.setMatrixAt(i, dummy.matrix);
    });
    roof.instanceMatrix.needsUpdate = true;
    scene.add(roof);
  }

  // Shipping containers in the Portside yard.
  if (city.containers.length) {
    const cont = new THREE.InstancedMesh(unitBox, new THREE.MeshLambertMaterial({ color: 0xffffff }), city.containers.length);
    const col = new THREE.Color();
    city.containers.forEach((c, i) => {
      dummy.position.set(c.x + c.w / 2, 7, c.y + c.h / 2);
      dummy.scale.set(c.w, 14, c.h);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      cont.setMatrixAt(i, dummy.matrix);
      cont.setColorAt(i, col.set(c.color));
    });
    cont.instanceMatrix.needsUpdate = true;
    if (cont.instanceColor) cont.instanceColor.needsUpdate = true;
    scene.add(cont);
  }

  // Palms: instanced trunks + instanced frond stars.
  if (city.palms.length) {
    const trunkGeo = new THREE.CylinderGeometry(1.4, 2.2, 16, 6);
    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x7a5a3a });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, city.palms.length);
    const frondPieces = [];
    for (let k = 0; k < 5; k += 1) {
      const p = new THREE.PlaneGeometry(22, 7);
      p.rotateX(-Math.PI / 3.2);
      p.rotateY((k / 5) * Math.PI * 2);
      p.translate(0, 17, 0);
      frondPieces.push(p);
    }
    const frondGeo = mergeGeometries(frondPieces);
    const frondMat = new THREE.MeshLambertMaterial({ color: 0x2f7a34, side: THREE.DoubleSide });
    const fronds = new THREE.InstancedMesh(frondGeo, frondMat, city.palms.length);
    city.palms.forEach((pl, i) => {
      dummy.position.set(pl.x, 8, pl.y);
      dummy.scale.set(1, 1, 1);
      dummy.rotation.set(0, (i * 2.399) % (Math.PI * 2), 0);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      fronds.setMatrixAt(i, dummy.matrix);
    });
    trunks.instanceMatrix.needsUpdate = true;
    fronds.instanceMatrix.needsUpdate = true;
    scene.add(trunks);
    scene.add(fronds);
  }

  // Street lamps: instanced poles + glowing heads.
  if (city.lamps.length) {
    const poleGeo = new THREE.CylinderGeometry(0.7, 0.9, 11, 5);
    const poleMat = new THREE.MeshLambertMaterial({ color: 0x2a2a32 });
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, city.lamps.length);
    const headGeo = new THREE.SphereGeometry(1.6, 8, 6);
    const headMat = new THREE.MeshLambertMaterial({ color: 0xfff2c0, emissive: 0xffd76a, emissiveIntensity: 0 });
    out.lampHeads.push(headMat);
    const heads = new THREE.InstancedMesh(headGeo, headMat, city.lamps.length);
    city.lamps.forEach((lp, i) => {
      dummy.position.set(lp.x, 5.5, lp.y);
      dummy.scale.set(1, 1, 1);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      poles.setMatrixAt(i, dummy.matrix);
      dummy.position.set(lp.x, 11.4, lp.y);
      dummy.updateMatrix();
      heads.setMatrixAt(i, dummy.matrix);
    });
    poles.instanceMatrix.needsUpdate = true;
    heads.instanceMatrix.needsUpdate = true;
    scene.add(poles);
    scene.add(heads);
  }

  // Marina docks, boats and beach umbrellas — a few hand-placed groups.
  const dockMat = new THREE.MeshLambertMaterial({ color: 0x8a6a4a });
  for (const dz of [420, 900, 1400, 1900]) {
    const dock = new THREE.Mesh(new THREE.BoxGeometry(70, 2, 16), dockMat);
    dock.position.set(3300, 1, dz);
    scene.add(dock);
  }
  const boatCols = [0xe8e8e8, 0xc83a3a, 0x3a7ac8, 0xe8c83a];
  boatCols.forEach((c, i) => {
    const boat = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(26, 5, 10), new THREE.MeshLambertMaterial({ color: c }));
    hull.position.y = 2.5;
    boat.add(hull);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(10, 5, 8), new THREE.MeshLambertMaterial({ color: 0xffffff }));
    cabin.position.set(-2, 7, 0);
    boat.add(cabin);
    boat.position.set(3300 + (i % 2) * 26, 0, 420 + i * 480 + 60);
    boat.rotation.y = (i % 2) * 0.2;
    scene.add(boat);
  });
  const umbMat = new THREE.MeshLambertMaterial({ color: 0xff7a5a });
  const umbPole = new THREE.MeshLambertMaterial({ color: 0xeeeeee });
  for (let i = 0; i < 6; i += 1) {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 8, 5), umbPole);
    pole.position.y = 4;
    g.add(pole);
    const top = new THREE.Mesh(new THREE.ConeGeometry(7, 4, 8), umbMat);
    top.position.y = 9;
    g.add(top);
    g.position.set(400 + i * 520, 0, 2580 + (i % 2) * 60);
    scene.add(g);
  }

  // The mission marker: a gold ring on the ground, a light beam and a
  // floating diamond. Missions move it; it hides when there is no target.
  const marker = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(34, 2.4, 8, 40),
    new THREE.MeshBasicMaterial({ color: 0xffd76a }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 2;
  marker.add(ring);
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(7, 12, 260, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffd76a, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }),
  );
  beam.position.y = 130;
  marker.add(beam);
  const gem = new THREE.Mesh(
    new THREE.OctahedronGeometry(9),
    new THREE.MeshBasicMaterial({ color: 0xffe97a }),
  );
  gem.position.y = 46;
  marker.add(gem);
  marker.visible = false;
  scene.add(marker);
  out.marker = marker;
  out.markerGem = gem;

  return out;
}
