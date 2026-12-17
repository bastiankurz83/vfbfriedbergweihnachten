// Highscores, zuletzt gewählter Spieler und Ton-Schalter in localStorage.

const KEY_HIGHSCORES = 'vfb-cup:highscores';
const KEY_LAST_PLAYER = 'vfb-cup:last-player';
const KEY_MUTED = 'vfb-cup:muted';

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // privater Modus o. Ä. – dann eben ohne Speichern
  }
}

/** { "max": { "elfmeter": 1250, "torwart": 340 } } */
export function getHighscores() {
  return read(KEY_HIGHSCORES, {});
}

export function getHighscore(playerId, game) {
  return getHighscores()[playerId]?.[game] ?? 0;
}

/** Speichert, wenn besser. Gibt true zurück bei neuem Rekord. */
export function submitScore(playerId, game, score) {
  const all = getHighscores();
  const mine = all[playerId] ?? {};
  if (score > (mine[game] ?? 0)) {
    mine[game] = score;
    all[playerId] = mine;
    write(KEY_HIGHSCORES, all);
    return true;
  }
  return false;
}

export function getLastPlayer() {
  return read(KEY_LAST_PLAYER, null);
}

export function setLastPlayer(id) {
  write(KEY_LAST_PLAYER, id);
}

const KEY_TEAMCODE = 'vfb-cup:teamcode';

/** Zuletzt richtig eingegebener Teamcode (wird mit dem aktuellen Code verglichen). */
export function getTeamCode() {
  return read(KEY_TEAMCODE, '');
}

export function setTeamCode(code) {
  write(KEY_TEAMCODE, code);
}

export function getMuted() {
  return read(KEY_MUTED, false);
}

export function setMuted(muted) {
  write(KEY_MUTED, !!muted);
}
