// Aufbau der Menü-Screens: Spielerauswahl, Spielauswahl (Start ist statisch im HTML).

import { getHighscore } from './storage.js';

function initials(name) {
  return name
    .split(/[\s-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');
}

/** Rundes Foto; fehlt es oder lädt nicht, Kreis in Vereinsfarbe mit Initialen. */
export function createAvatar(player) {
  const wrap = document.createElement('span');
  wrap.className = 'avatar';

  const showInitials = () => {
    wrap.textContent = '';
    const span = document.createElement('span');
    span.className = 'initials';
    span.textContent = initials(player.vorname);
    wrap.append(span);
  };

  if (player.foto) {
    const img = new Image();
    img.alt = '';
    img.decoding = 'async';
    img.draggable = false;
    img.src = player.foto;
    img.addEventListener('error', showInitials, { once: true });
    wrap.append(img);
  } else {
    showInitials();
  }
  return wrap;
}

/**
 * Baut das Spieler-Raster.
 * onPick(player, element) wird beim Antippen aufgerufen.
 */
export function renderPlayerGrid(container, players, selectedId, onPick) {
  container.textContent = '';
  for (const player of players) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'player';
    btn.setAttribute('role', 'listitem');
    btn.dataset.id = player.id;
    btn.setAttribute('aria-label', `${player.vorname}, Nummer ${player.nummer}`);
    if (player.id === selectedId) btn.classList.add('selected');

    const name = document.createElement('span');
    name.className = 'player-name';
    name.textContent = player.vorname;

    const num = document.createElement('span');
    num.className = 'player-num';
    num.textContent = player.nummer;

    btn.append(createAvatar(player), name, num);
    btn.addEventListener('click', () => onPick(player, btn));
    container.append(btn);
  }
}

export function markSelected(container, id) {
  for (const el of container.querySelectorAll('.player')) {
    el.classList.toggle('selected', el.dataset.id === id);
  }
}

/** Kopfbereich „das bist du“ und Rekorde auf den Spielkarten. */
export function renderGameSelect(meContainer, player) {
  meContainer.textContent = '';
  const name = document.createElement('span');
  name.className = 'player-name';
  name.textContent = `${player.vorname} · ${player.nummer}`;
  meContainer.append(createAvatar(player), name);

  for (const el of document.querySelectorAll('[data-best]')) {
    el.textContent = getHighscore(player.id, el.dataset.best).toLocaleString('de-DE');
  }
}

/** Fotos einmal beim Start vorladen, damit später alles sofort da ist. */
export function preloadImages(urls) {
  return Promise.all(
    urls.filter(Boolean).map(
      (src) =>
        new Promise((resolve) => {
          const img = new Image();
          img.onload = img.onerror = () => resolve(img);
          img.src = src;
        }),
    ),
  );
}
