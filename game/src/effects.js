// Particles and feedback for AZURA BAY 3D: muzzle flashes, sparks and skid
// marks as small 3D meshes; floating text lives in state.fx as plain data
// and the HUD turns the latest one into a toast. Everything is aged here
// and its meshes are cleaned up when it dies.

import { yawFromAngle } from './render.js';

const _sparkMat = new THREE.MeshBasicMaterial({ color: 0xffc860 });
const _muzzleMat = new THREE.MeshBasicMaterial({ color: 0xffe97a });
const _swingMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 });
const _skidMat = new THREE.MeshBasicMaterial({ color: 0x0a0a0c, transparent: true, opacity: 0.55 });

export function updateEffects(state, dt) {
  for (const f of state.fx) f.t += dt;
  state.fx = state.fx.filter((f) => f.t < f.life);
  for (const s of state.skids) s.t += dt;
  state.skids = state.skids.filter((s) => s.t < 6);
  if (state.dialogue) {
    state.dialogue.t += dt;
    if (state.dialogue.t >= state.dialogue.life) state.dialogue = null;
  }
}

export function syncEffectMeshes(scene, state, time) {
  // One mesh per live spark / muzzle / swing effect, created lazily.
  for (const f of state.fx) {
    if (f.kind === 'text') continue;
    if (!f.mesh) {
      let mesh;
      if (f.kind === 'spark') {
        mesh = new THREE.Mesh(new THREE.OctahedronGeometry(2.6), _sparkMat);
      } else if (f.kind === 'muzzle') {
        mesh = new THREE.Mesh(new THREE.BoxGeometry(8, 3, 3), _muzzleMat);
      } else {
        mesh = new THREE.Mesh(new THREE.BoxGeometry(16, 1.5, 4), _swingMat);
      }
      mesh.userData.fx = true;
      f.mesh = mesh;
      scene.add(mesh);
    }
    const left = 1 - f.t / f.life;
    f.mesh.position.set(f.x, f.kind === 'spark' ? 8 : 12, f.y);
    f.mesh.rotation.y = yawFromAngle(f.angle || 0);
    const s = f.kind === 'spark' ? 0.6 + left * 1.2 : 1;
    f.mesh.scale.set(s, s, s);
    f.mesh.visible = left > 0;
  }
  // Remove meshes of effects that died.
  for (const child of scene.children.slice()) {
    if (child.userData && child.userData.fx && !state.fx.some((f) => f.mesh === child)) {
      scene.remove(child);
    }
  }

  // Skid marks: dark strips laid along the car's path, fading out.
  for (const s of state.skids) {
    if (!s.mesh) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(26, 0.4, 5), _skidMat.clone());
      mesh.userData.skid = true;
      s.mesh = mesh;
      scene.add(mesh);
    }
    s.mesh.position.set(s.x, 0.4, s.y);
    s.mesh.rotation.y = yawFromAngle(s.angle);
    s.mesh.material.opacity = 0.55 * (1 - s.t / 6);
    s.mesh.visible = true;
  }
  for (const child of scene.children.slice()) {
    if (child.userData && child.userData.skid && !state.skids.some((s) => s.mesh === child)) {
      scene.remove(child);
    }
  }

  // The sea drifts and the mission marker's gem bobs and spins.
  if (state.cityMeshes && state.cityMeshes.sea) {
    state.cityMeshes.sea.offset.x = (time * 0.008) % 1;
    state.cityMeshes.sea.offset.y = (time * 0.004) % 1;
  }
  if (state.cityMeshes && state.cityMeshes.markerGem) {
    state.cityMeshes.markerGem.position.y = 46 + Math.sin(time * 3) * 5;
    state.cityMeshes.markerGem.rotation.y = time * 1.6;
  }
  if (state.cityMeshes && state.cityMeshes.marker) {
    const m = state.marker;
    if (m) {
      state.cityMeshes.marker.visible = true;
      state.cityMeshes.marker.position.set(m.x, 0, m.y);
    } else {
      state.cityMeshes.marker.visible = false;
    }
  }
}
