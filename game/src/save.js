// Saving AZURA BAY: money, respect, mission progress and the best chase
// score, in localStorage under one key. Every read and write is guarded so
// a browser that blocks storage never breaks the game.

const KEY = 'azura-bay-save-v1';

export function loadSave() {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (typeof data !== 'object' || data === null) return null;
    return data;
  } catch (e) {
    return null;
  }
}

export function writeSave(state) {
  try {
    const data = {
      money: state.player.money,
      respect: state.player.respect,
      missionIdx: state.missions.idx,
      allDone: state.missions.allDone,
      ammo: state.player.ammo,
      savedAt: Date.now(),
    };
    window.localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch (e) {
    return false;
  }
}

export function applySave(state, data) {
  if (!data) return;
  const p = state.player;
  if (typeof data.money === 'number') p.money = data.money;
  if (typeof data.respect === 'number') p.respect = data.respect;
  if (typeof data.ammo === 'number') p.ammo = data.ammo;
  if (typeof data.missionIdx === 'number') {
    state.missions.idx = Math.max(0, Math.min(data.missionIdx, 6));
    state.missions.allDone = !!data.allDone;
  }
}

export function clearSave() {
  try {
    window.localStorage.removeItem(KEY);
  } catch (e) {
    // Storage is optional; the game plays on without it.
  }
}

// A short line for the title screen when a save exists.
export function saveSummary(data) {
  if (!data) return null;
  const when = data.savedAt ? new Date(data.savedAt) : null;
  const date = when ? when.toLocaleDateString() : 'earlier';
  return `Continue — $${data.money || 0} · ${data.respect || 0} respect · mission ${(data.missionIdx || 0) + 1} of 6 · saved ${date}`;
}
