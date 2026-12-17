// Alle Spielwerte an einer Stelle – hier kannst du selbst nachjustieren.

export const CONFIG = {
  // Logische Spielfeld-Auflösung (Hochformat)
  welt: {
    breite: 390,
    hoehe: 844,
    // So viel der Höhe darf auf breiten/kurzen Handys oben und unten abgeschnitten werden (zusammen),
    // damit seitlich keine Balken entstehen. Wichtiges liegt daher zwischen y = 95 und y = 750.
    zuschnitt: 0.22,
  },

  // Effekte
  schnee: {
    flocken: 80,          // normale Geräte
    flockenSchwach: 40,   // schwache Geräte (wenig Kerne / Arbeitsspeicher)
  },

  // Bildschirm-Abläufe
  ui: {
    auswahlVerzoegerungMs: 480, // nach Antippen eines Spielers bis zur Spielauswahl
    toastMs: 1800,
    countdownSchritt: 0.75,     // Sekunden pro „3 – 2 – 1 – Pfiff“
  },

  // ---------------- Spiel 1: Elfmeterschießen ----------------
  elfmeter: {
    schuesseProLevel: 5,
    toreFuerNaechstesLevel: 3,

    // Wischen
    minWischLaenge: 30,      // kürzere Wische werden ignoriert (Fehltipps)
    zielFaktor: 1.0,         // >1 = Richtung empfindlicher
    hoeheStart: 40,          // Wischlänge (Welt-px), ab der der Ball steigt
    hoeheLatte: 320,         // Wischlänge, bei der der Ball auf Lattenhöhe ankommt
    drueberAb: 1.06,         // Anteil der Lattenhöhe, ab dem der Ball drüber geht
    effetMax: 60,            // maximale Kurve (px) bei gebogenem Wisch

    // Ballflug
    flugzeit: 0.6,           // Sekunden bis zum Tor
    ballStartGroesse: 1.0,
    ballZielGroesse: 0.45,
    pfostenBreite: 7,        // Trefferzone von Pfosten und Latte (px)

    // Torhüter
    sprungVerzoegerung: [0.1, 0.2], // Sekunden nach dem Schuss
    sprungDauer: 0.35,
    // quote: Wahrscheinlichkeit für die richtige Ecke
    // weite: wie weit (px) er zur Seite springt; radius: Hände/Körper seitlich (px)
    // hoehe: wie hoch er in der Mitte reicht (px, Tor ist 128 hoch und 318 breit)
    // hoeheVerlust: so viel Höhe verliert er je px Seitensprung (obere Ecken bleiben schwer)
    level: [
      { typ: 'schneemann', name: 'Schneemann', quote: 0.40, weite: 60, radius: 57, hoehe: 88, hoeheVerlust: 0.30 },
      { typ: 'rentier', name: 'Rentier', quote: 0.55, weite: 88, radius: 60, hoehe: 101, hoeheVerlust: 0.28 },
      { typ: 'weihnachtsmann', name: 'Weihnachtsmann', quote: 0.70, weite: 110, radius: 64, hoehe: 110, hoeheVerlust: 0.25 },
      { typ: 'trainer', name: 'Trainer', quote: 0.75, weite: 115, radius: 66, hoehe: 115, hoeheVerlust: 0.25, bonus: true },
    ],
    suddenDeathPlus: 0.03,   // Torwart-Quote steigt je Tor im Sudden Death
    suddenDeathMaxQuote: 0.95,

    // Geschenk als Bonus-Ziel
    geschenkJedenSchuss: 2,  // bei jedem 2. Schuss
    geschenkRadius: 24,

    // Punkte
    punkte: {
      tor: 100,
      obereEcke: 50,
      geschenk: 150,
      serieAb: 3,            // ab dem 3. Tor in Folge …
      serieJeTor: 25,        // … +25 × (Serie − 2)
      levelGeschafft: 200,
      trainerBesiegt: 500,
    },
  },
};

// ---------------- Sound ----------------
CONFIG.sound = {
  // Lautstärke der drei Kanäle (0..1)
  kanaele: { atmo: 1.0, effekte: 0.9, stimme: 1.0 },
  atmoMenue: 0.15,         // Stadionatmosphäre in den Menüs
  atmoSpiel: 0.25,         // … und im Spiel (Konzept: ca. 25 %)
  sprecherTempo: 1.12,     // Sprachausgabe etwas schneller
  sprecherTonhoehe: 1.0,
  sprecherVerzoegerung: 0.7, // Sekunden nach dem Torjubel
  glanzparadeAlle: 5,      // Stadionsprecher bei jeder 5. Parade in Folge (und goldenem Ball)
};

// ---------------- Spiel 2: Torwart-Challenge ----------------
CONFIG.torwart = {
  leben: 3,
  fangRadius: 78,          // Abstand (px) zwischen Handschuhen und Objekt, der noch als gehalten zählt
                           // (Handschuh-Grafik ≈ 60 px, also ca. 1,3-fach)
  hechtZeit: 0.15,         // Sekunden, bis der Torwart nach einem Tipp an der Stelle ist
  halteZeit: 0.4,          // so lange bleibt er nach dem Loslassen dort, dann zurück zur Mitte
  serieAb: 5,              // ab 5 Paraden in Folge zählen Punkte doppelt
  serieFaktor: 2,

  // Stufen: ab Sekunde, Flugzeit, Abstand zwischen Schüssen, max. gleichzeitig in der Luft
  stufen: [
    { ab: 0, flug: 1.6, abstand: 1.8, gleichzeitig: 1 },
    { ab: 20, flug: 1.3, abstand: 1.4, gleichzeitig: 1 },
    { ab: 45, flug: 1.1, abstand: 1.1, gleichzeitig: 2 },
    { ab: 75, flug: 0.9, abstand: 0.9, gleichzeitig: 2 },
  ],
  stufe4Schneller: 0.05,   // Stufe 4: Flugzeit sinkt alle 15 s um 0,05 s …
  stufe4Alle: 15,
  minFlug: 0.6,            // … bis mindestens 0,6 s

  // Objekte: Punkte bei Parade, Flugzeit-Faktor, Anteil (Wahrscheinlichkeit), ab Stufe, Leben weg bei Gegentor
  objekte: {
    ball: { punkte: 10, tempo: 1.0, anteil: 0.50, abStufe: 1, lebenWeg: true },
    schneeball: { punkte: 5, tempo: 0.85, anteil: 0.22, abStufe: 1, lebenWeg: true },
    geschenk: { punkte: 25, tempo: 1.0, anteil: 0.16, abStufe: 1, lebenWeg: true },
    gold: { punkte: 50, tempo: 0.7, anteil: 0.05, abStufe: 1, lebenWeg: false },
    kohle: { punkte: -20, tempo: 1.0, anteil: 0.14, abStufe: 3, lebenWeg: false },
  },
};

// ?debug=1 in der URL
export const DEBUG = new URLSearchParams(location.search).get('debug') === '1';
