// Start, Screen-Wechsel, Zustand.

import { CONFIG, DEBUG } from './config.js';
import { Backdrop } from './effects.js';
import { renderPlayerGrid, markSelected, renderGameSelect, preloadImages, createAvatar } from './screens.js';
import {
  getLastPlayer, setLastPlayer, getMuted, setMuted, submitScore, getHighscores, getTeamCode, setTeamCode,
} from './storage.js';
import { GameShell } from './game-loop.js';
import { createPlayerSprite } from './player-sprite.js';
import { PenaltyGame } from './penalty.js';
import { KeeperGame } from './keeper.js';
import { audio } from './audio.js';
import { drawCard, shareCard } from './card.js';
import { isPackage, openPackage, normalizeCode } from './teamcrypt.js';

// ---------- Fehleranzeige auf dem Bildschirm (?debug=1 oder bei Startfehlern) ----------
const errorBox = document.getElementById('error-box');
function showError(msg) {
  errorBox.hidden = false;
  errorBox.textContent += `${msg}\n`;
}
if (DEBUG) {
  window.addEventListener('error', (e) => showError(`${e.message} (${e.filename?.split('/').pop()}:${e.lineno})`));
  window.addEventListener('unhandledrejection', (e) => showError(`Promise: ${e.reason?.message ?? e.reason}`));
}

// ---------- Zustand ----------
const state = {
  data: null,        // Inhalt von players.json
  players: [],
  player: null,      // gewählter Spieler
  game: null,        // 'elfmeter' | 'torwart'
  screen: 'start',
  muted: getMuted(),
  pkg: null,         // verschlüsseltes Team-Paket (data/team.enc)
  unlocked: false,
};

const GAME_NAMES = { elfmeter: 'Elfmeterschießen', torwart: 'Torwart-Challenge' };

// ---------- DOM ----------
const $ = (id) => document.getElementById(id);
const screens = Object.fromEntries(
  [...document.querySelectorAll('.screen')].map((el) => [el.dataset.screen, el]),
);
const btnBack = $('btn-back');
const btnBackLabel = $('btn-back-label');
const btnSound = $('btn-sound');
const btnPause = $('btn-pause');
const hud = $('hud');
const pauseOverlay = $('pause-overlay');
const toastEl = $('toast');
const backdrop = new Backdrop($('bg-canvas'));
const shell = new GameShell($('game-canvas'));
if (DEBUG) window.__audio = audio; // zum Testen

// Zurück-Ziel und Beschriftung je Screen
const NAV = {
  start: { back: null },
  players: { back: 'start' },
  games: { back: 'players', label: 'Spieler wechseln' },
  game: { back: null }, // im Spiel gibt es stattdessen den Pause-Knopf
  result: { back: 'games' },
  best: { back: 'games' },
};

// ---------- Hilfen ----------
let toastTimer;
export function toast(text) {
  toastEl.textContent = text;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), CONFIG.ui.toastMs);
}

function applyMuted() {
  document.body.classList.toggle('muted', state.muted);
  btnSound.setAttribute('aria-pressed', String(!state.muted));
}

// ---------- Screen-Wechsel ----------
function show(name) {
  if (!screens[name]) return;
  if (state.screen === 'game' && name !== 'game') {
    shell.stop();
    pauseOverlay.hidden = true;
  }
  for (const [key, el] of Object.entries(screens)) el.hidden = key !== name;
  state.screen = name;

  const nav = NAV[name];
  btnBack.hidden = !nav.back;
  btnBackLabel.textContent = nav.label ?? '';
  btnPause.hidden = name !== 'game';
  hud.hidden = name !== 'game';

  // Hintergrund-Animation nur in Menüs; im Spiel zeichnet das Spiel selbst.
  if (name === 'game') backdrop.stop();
  else backdrop.start();
  audio.setAtmoLevel(name === 'game' ? CONFIG.sound.atmoSpiel : CONFIG.sound.atmoMenue);

  if (name === 'players') {
    markSelected($('player-grid'), state.player?.id);
    const sel = $('player-grid').querySelector('.selected');
    if (sel) sel.scrollIntoView({ block: 'center' });
    else screens.players.scrollTop = 0;
  }
  if (name === 'games' && state.player) renderGameSelect($('me'), state.player);
  if (name === 'best') renderBestList();
  if (name === 'result' && !state.lastResult) return show('games');
  // Spiel über den Verlauf erreicht (z. B. Vorwärts-Taste) ohne laufendes Spiel → zurück zur Auswahl
  if (name === 'game' && !shell.running) show('games');
}

/** Vorwärts navigieren (mit Browser-Verlauf, damit Android-Zurück funktioniert). */
function go(name, replace = false) {
  if (replace) history.replaceState({ screen: name }, '');
  else history.pushState({ screen: name }, '');
  show(name);
}

function back() {
  if (history.state?.screen && history.state.screen !== 'start') history.back();
  else show(NAV[state.screen].back ?? 'start');
}

window.addEventListener('popstate', (e) => show(e.state?.screen ?? 'start'));

// ---------- Spiele ----------
let spriteCache = {};
async function sprites() {
  const key = state.player.id;
  if (!spriteCache[key]) {
    const trainerPlayer = { id: 'trainer', vorname: state.data.trainer?.name ?? 'Trainer', nummer: '', foto: state.data.trainer?.foto };
    const [shooter, keeper, trainer] = await Promise.all([
      createPlayerSprite(state.data, state.player, 'feld'),
      createPlayerSprite(state.data, state.player, 'torwart'),
      createPlayerSprite(state.data, trainerPlayer, 'torwart'),
    ]);
    spriteCache = { [key]: { shooter, keeper, trainer } };
  }
  return spriteCache[key];
}

function updateHud({ score, label }) {
  $('hud-score').textContent = score.toLocaleString('de-DE');
  $('hud-label').textContent = label;
}

async function startGame(game) {
  if (!state.player) return go('players');
  state.game = game;
  const { shooter, keeper, trainer } = await sprites();
  if (state.screen === 'game') history.replaceState({ screen: 'game' }, '');
  else history.pushState({ screen: 'game' }, '');
  // Spiel vor show() starten, damit show('game') es als laufend erkennt
  for (const [key, el] of Object.entries(screens)) el.hidden = key !== 'game';
  pauseOverlay.hidden = true;
  const common = {
    data: state.data,
    player: state.player,
    onHud: updateHud,
    onEnd: (res) => showResult(res),
    onEvent: (name, info) => gameSound(name, info),
  };
  const instance = game === 'torwart'
    ? new KeeperGame({ ...common, keeper })
    : new PenaltyGame({ ...common, shooter, trainer });
  if (DEBUG) window.__game = instance; // zum Testen
  shell.start(instance);
  show('game');
}

// ---------- Sound zu Spiel-Ereignissen ----------
function announcement(player, kind) {
  const n = player.nummer;
  const name = player.vorname;
  if (kind === 'tor') {
    const wer = player.geschlecht === 'w' ? 'Torschützin' : 'Torschütze';
    return `Toooor für den ${state.data.verein?.split(' ')[0] ?? 'VfB'}! ${wer} mit der Nummer ${n}: ${name}!`;
  }
  if (kind === 'parade') return `Was für eine Parade! Die Nummer ${n}: ${name}!`;
  return `Mit der Nummer ${n}: ${name}!`;
}

function gameSound(name, info = {}) {
  const S = CONFIG.sound;
  switch (name) {
    case 'countdown': audio.play('tap', { volume: 0.7 }); break;
    case 'pfiff': audio.play('whistle'); break;
    case 'level': if (info.level > 1) audio.play('whistle'); break;
    case 'stufe': audio.play('whistle'); break;
    case 'kick': audio.play('kick'); break;
    case 'schuss': audio.play('kick', { volume: 0.35, rate: 1.1 }); break;
    case 'tor':
      audio.play('net');
      audio.play('goal-cheer');
      audio.swell(2, 3);
      audio.announce(announcement(info.player, 'tor'), { file: info.player.ansage, delay: S.sprecherVerzoegerung });
      break;
    case 'gehalten':
      audio.play('save', { volume: 0.7 });
      audio.play('crowd-ohh');
      break;
    case 'vorbei': audio.play('crowd-ohh'); break;
    case 'pfosten':
      audio.play('post');
      audio.play('crowd-ohh', { volume: 0.8, delay: 0.15 });
      break;
    case 'geschenk': audio.play('bells'); break;
    case 'hohoho': audio.play('hohoho', { channel: 'stimme' }); break;
    case 'levelGeschafft': audio.play('cheer-short'); audio.swell(1.6, 1.5); break;
    case 'parade': {
      audio.play('save');
      const glanz = info.type === 'gold' || (info.streak > 0 && info.streak % S.glanzparadeAlle === 0);
      audio.play('cheer-short', { volume: info.streak >= 5 ? 0.85 : 0.5 });
      if (glanz) {
        audio.swell(1.7, 2);
        audio.announce(announcement(info.player, 'parade'), { delay: 0.4 });
      }
      break;
    }
    case 'gold': audio.play('bells'); break;
    case 'kohle': audio.play('crowd-ohh', { volume: 0.6 }); break;
    case 'gegentor':
      audio.play('net');
      audio.play('glass');
      audio.play('goal-cheer', { volume: 0.3, rate: 0.92 }); // Jubel der Gegner, leise im Hintergrund
      break;
    case 'goldVerpasst': audio.play('crowd-ohh', { volume: 0.5 }); break;
    case 'ende': audio.play('whistle-end'); break;
    default: break;
  }
}

function showResult(res) {
  const record = submitScore(state.player.id, res.spiel, res.punkte);
  state.lastResult = { result: res, record };
  // Weihnachtskarte zeichnen (Fotos sind vorgeladen, dauert nur einen Moment)
  drawCard($('card-canvas'), { data: state.data, player: state.player, result: res, record }).catch((err) =>
    showError(`Karte: ${err.message}`),
  );

  $('result-game').textContent = GAME_NAMES[res.spiel];
  $('result-record').hidden = !record;
  $('result-detail').textContent =
    res.spiel === 'elfmeter'
      ? `${res.tore} ${res.tore === 1 ? 'Tor' : 'Tore'} · ${res.level}`
      : `${res.paraden} ${res.paraden === 1 ? 'Parade' : 'Paraden'} · Stufe ${res.stufe} · ${res.zeit} s`;
  const title = $('result-title');
  title.hidden = !res.trainerBezwinger;
  title.textContent = '🏆 Trainer-Bezwinger' + (state.player.geschlecht === 'w' ? 'in' : '');

  go('result', true);
  // Hochzählen
  const el = $('result-score');
  const target = res.punkte;
  const t0 = performance.now();
  const dur = Math.min(1600, 400 + target / 3);
  const tick = (now) => {
    const p = Math.min(1, (now - t0) / dur);
    el.textContent = Math.round(target * (1 - (1 - p) ** 3)).toLocaleString('de-DE');
    if (p < 1 && state.screen === 'result') requestAnimationFrame(tick);
    else if (record && p >= 1 && state.screen === 'result') {
      audio.play('record');
      audio.swell(1.8, 2);
    }
  };
  requestAnimationFrame(tick);
}

// ---------- Ereignisse ----------
btnBack.addEventListener('click', back);

btnSound.addEventListener('click', () => {
  state.muted = !state.muted;
  setMuted(state.muted);
  applyMuted();
  audio.setMuted(state.muted);
  if (!state.muted) {
    audio.unlock();
    audio.startAtmo();
  }
});

btnPause.addEventListener('click', () => {
  shell.pause();
  pauseOverlay.hidden = false;
});
$('btn-resume').addEventListener('click', () => {
  pauseOverlay.hidden = true;
  shell.resume();
});
$('btn-restart').addEventListener('click', () => startGame(state.game));
$('btn-quit').addEventListener('click', () => back());
$('btn-again').addEventListener('click', () => startGame(state.game));
$('btn-other').addEventListener('click', () => back());

let sharing = false;
$('btn-share').addEventListener('click', async () => {
  if (sharing || !state.lastResult) return;
  sharing = true;
  try {
    const how = await shareCard($('card-canvas'), state.player);
    if (how === 'heruntergeladen') toast('Karte gespeichert 🎄');
  } catch (err) {
    toast('Speichern hat nicht geklappt');
    if (DEBUG) showError(`Teilen: ${err.message}`);
  } finally {
    sharing = false;
  }
});

$('btn-best').addEventListener('click', () => {
  renderBestList();
  go('best');
});

/** Bestenliste aller Spieler, die auf diesem Handy gespielt haben. */
function renderBestList() {
  const scores = getHighscores();
  const box = $('best-lists');
  box.textContent = '';
  for (const game of ['elfmeter', 'torwart']) {
    const list = document.createElement('div');
    list.className = 'best-list';
    const h = document.createElement('h3');
    h.textContent = GAME_NAMES[game];
    list.append(h);
    const rows = state.players
      .map((p) => ({ p, score: scores[p.id]?.[game] ?? 0 }))
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 10);
    if (!rows.length) {
      const empty = document.createElement('p');
      empty.className = 'best-empty';
      empty.textContent = 'Noch niemand – spiel als Erstes!';
      list.append(empty);
    }
    rows.forEach((r, i) => {
      const row = document.createElement('div');
      row.className = 'best-row' + (r.p.id === state.player?.id ? ' me-row' : '');
      const rank = document.createElement('span');
      rank.className = 'best-rank';
      rank.textContent = ['🥇', '🥈', '🥉'][i] ?? String(i + 1);
      const name = document.createElement('span');
      name.className = 'best-name';
      name.textContent = `${r.p.vorname} · ${r.p.nummer}`;
      const score = document.createElement('span');
      score.className = 'best-score';
      score.textContent = r.score.toLocaleString('de-DE');
      row.append(rank, createAvatar(r.p), name, score);
      list.append(row);
    });
    box.append(list);
  }
}

// App im Hintergrund → Spiel anhalten
document.addEventListener('visibilitychange', () => {
  audio.setBackground(document.hidden);
  if (document.hidden && state.screen === 'game' && shell.running && !shell.paused) {
    shell.pause();
    pauseOverlay.hidden = false;
  }
});

$('btn-kickoff').addEventListener('click', () => {
  // Erster Tipp: Ton freischalten und leise Stadionatmosphäre starten
  audio.unlock();
  audio.startAtmo();
  audio.play('whistle', { volume: 0.6 });
  go('players');
});

for (const card of document.querySelectorAll('.game-card')) {
  card.addEventListener('click', () => startGame(card.dataset.game));
}

let pickTimer;
function pickPlayer(player, el) {
  state.player = player;
  setLastPlayer(player.id);
  markSelected($('player-grid'), player.id);
  el.classList.remove('jump');
  void el.offsetWidth; // Animation neu starten
  el.classList.add('jump');
  // Stadionsprecher: „Mit der Nummer 7: Max!“
  audio.play('bells', { volume: 0.5 });
  audio.announce(announcement(player, 'auswahl'), { delay: 0.25 });
  clearTimeout(pickTimer);
  pickTimer = setTimeout(() => {
    if (state.screen === 'players') go('games');
  }, CONFIG.ui.auswahlVerzoegerungMs);
}

// Klick-Ton für alle Buttons; außerdem Ton nach iOS-Unterbrechungen wieder aufwecken
document.addEventListener('pointerdown', () => audio.wake(), true);
document.addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (btn && !btn.classList.contains('player') && btn.id !== 'btn-kickoff') audio.play('tap', { volume: 0.8 });
});

// Doppeltipp-Zoom und Pinch auf iOS verhindern
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());

// ---------- Start ----------
async function init() {
  applyMuted();
  audio.setMuted(state.muted);
  audio.prefetch();
  history.replaceState({ screen: 'start' }, '');
  show('start');

  // Team-Daten: verschlüsseltes Paket (öffentlicher Webspace) oder offene players.json (lokal)
  const enc = await fetch('data/team.enc', { cache: 'no-cache' }).catch(() => null);
  if (enc?.ok) {
    const buf = await enc.arrayBuffer();
    if (!isPackage(buf)) throw new Error('data/team.enc ist beschädigt');
    state.pkg = buf;
  } else {
    const res = await fetch('data/players.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`Team-Daten nicht ladbar (team.enc / players.json: ${res.status})`);
    applyData(await res.json());
  }
  // Schrift für Canvas-Texte sicher laden
  document.fonts?.load('700 20px Fredoka').catch(() => {});

  // Teamcode: aus dem Link (?code=…), schon einmal eingegeben, oder Abfrage zeigen
  const params = new URLSearchParams(location.search);
  let fromLink = null;
  if (params.has('code')) {
    fromLink = params.get('code');
    params.delete('code');
    const rest = params.toString();
    history.replaceState(history.state, '', location.pathname + (rest ? `?${rest}` : '') + location.hash);
  }
  for (const code of [fromLink, getTeamCode()]) {
    if (code && (await tryCode(code))) return;
  }
  if (!state.pkg && !plainCode()) unlockApp(); // offene Daten ohne Code
  else showCodeForm();
}

/** Übernimmt die Team-Daten (Farben, Untertitel, Spielerliste). */
function applyData(data) {
  state.data = data;
  state.players = data.spieler ?? [];
  const farben = data.farben ?? {};
  const root = document.documentElement.style;
  if (farben.primaer) root.setProperty('--vfb-primaer', farben.primaer);
  if (farben.sekundaer) root.setProperty('--vfb-sekundaer', farben.sekundaer);
  if (farben.akzent) root.setProperty('--vfb-akzent', farben.akzent);
  if (farben.nacht) root.setProperty('--nacht', farben.nacht);
  if (farben.gold) root.setProperty('--gold', farben.gold);
  $('start-sub').textContent = `${data.mannschaft ?? ''} ${data.saison ?? ''}`.trim();
}

// ---------- Teamcode ----------
// Online (team.enc): Der Code ist der Schlüssel – ohne ihn sind Namen und Fotos nicht lesbar.
// Lokal (players.json): nur eine einfache Abfrage gegen "teamcode".
const plainCode = () => normalizeCode(state.data?.teamcode);

/** Probiert einen Code. Bei Erfolg wird er gemerkt und die App freigeschaltet. */
async function tryCode(code) {
  if (state.unlocked) return true;
  if (state.pkg) {
    const data = await openPackage(state.pkg, code);
    if (!data) return false;
    applyData(data);
  } else if (!plainCode() || normalizeCode(code) !== plainCode()) {
    return false;
  }
  setTeamCode(normalizeCode(code));
  unlockApp();
  return true;
}

function showCodeForm() {
  $('code-form').hidden = false;
  $('btn-kickoff').hidden = true;
}

/** Erst nach dem richtigen Code werden Spielerliste und Fotos geladen. */
function unlockApp() {
  $('code-form').hidden = true;
  $('btn-kickoff').hidden = false;
  if (state.unlocked) return;
  state.unlocked = true;
  const lastId = getLastPlayer();
  state.player = state.players.find((p) => p.id === lastId) ?? null;
  renderPlayerGrid($('player-grid'), state.players, state.player?.id, pickPlayer);
  preloadImages([
    ...state.players.map((p) => p.foto),
    state.data.trainer?.foto,
    state.data.logoTrikot,
  ]);
}

$('code-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = $('code-input');
  const btn = $('code-submit');
  if (btn.disabled) return;
  audio.unlock();
  btn.disabled = true;
  btn.textContent = 'Prüfe …';
  const ok = await tryCode(input.value).catch((err) => { showError(err.message); return false; });
  btn.disabled = false;
  btn.textContent = 'Los!';
  if (ok) {
    input.blur();
    $('code-error').hidden = true;
    audio.play('bells', { volume: 0.7 });
  } else {
    input.classList.remove('wrong');
    void input.offsetWidth; // Animation neu starten
    input.classList.add('wrong');
    $('code-error').hidden = false;
    navigator.vibrate?.(150);
    input.select();
  }
});
$('code-input').addEventListener('input', () => {
  $('code-input').classList.remove('wrong');
  $('code-error').hidden = true;
});

init().catch((err) => {
  showError(`Startfehler: ${err.message}`);
  console.error(err);
});
