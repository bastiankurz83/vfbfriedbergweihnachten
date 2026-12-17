/**
 * Verschlüsseltes Team-Paket (data/team.enc).
 *
 * Damit die App auf einem öffentlichen Webspace (z. B. GitHub Pages) liegen kann,
 * stehen Spielerliste und Fotos nur verschlüsselt im Repository. Erst mit dem
 * richtigen Teamcode entschlüsselt der Browser das Paket.
 *
 * Dateiformat:  "VFB1" | salt (16) | iv (12) | AES-GCM-Chiffrat
 * Schlüssel:    PBKDF2-SHA256 (ITERATIONEN) aus dem normalisierten Teamcode
 * Klartext:     uint32 LE Länge des JSON | JSON | Dateibytes hintereinander
 *               JSON = { data: <players.json ohne teamcode>,
 *                        dateien: { "<pfad>": [offset, laenge, mime] } }
 *
 * Das Gegenstück zum Verschlüsseln steckt in tools/verschluesseln.html
 * (gleiche Konstanten!).
 */

export const MAGIC = 'VFB1';
export const ITERATIONEN = 250000;

/** Groß/klein und Leerzeichen sind egal: "Weihnachten 2026" = "weihnachten2026". */
export const normalizeCode = (c) => String(c ?? '').trim().toLowerCase().replace(/\s+/g, '');

async function deriveKey(code, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(normalizeCode(code)), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONEN },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt'],
  );
}

/** Prüft, ob die Datei das Paketformat hat. */
export function isPackage(buf) {
  const head = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
  return new TextDecoder().decode(head) === MAGIC;
}

/**
 * Entschlüsselt das Paket. Gibt null zurück, wenn der Code falsch ist.
 * Fotos werden zu Blob-URLs; die Pfade in data werden entsprechend ersetzt.
 */
export async function openPackage(buf, code) {
  if (!globalThis.crypto?.subtle) throw new Error('Dieser Browser kann das Team-Paket nicht entschlüsseln (nur über https möglich).');
  const bytes = new Uint8Array(buf);
  const salt = bytes.slice(4, 20);
  const iv = bytes.slice(20, 32);
  let plain;
  try {
    const key = await deriveKey(code, salt);
    plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, bytes.slice(32)));
  } catch {
    return null; // falscher Code (Prüfsumme passt nicht)
  }
  const len = new DataView(plain.buffer).getUint32(0, true);
  const meta = JSON.parse(new TextDecoder().decode(plain.subarray(4, 4 + len)));
  const start = 4 + len;
  const urls = {};
  for (const [pfad, [off, laenge, mime]] of Object.entries(meta.dateien ?? {})) {
    const blob = new Blob([plain.subarray(start + off, start + off + laenge)], { type: mime });
    urls[pfad] = URL.createObjectURL(blob);
  }
  const data = meta.data;
  const swap = (p) => (p && urls[p]) || p;
  for (const s of data.spieler ?? []) s.foto = swap(s.foto);
  if (data.trainer) data.trainer.foto = swap(data.trainer.foto);
  return data;
}
