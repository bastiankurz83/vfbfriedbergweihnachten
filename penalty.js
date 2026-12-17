// Spiel 1: Weihnachts-Elfmeterschießen.
// Wischen vom Ball Richtung Tor: Richtung = Zielpunkt, Länge = Höhe, Bogen = Effet.

import { CONFIG, DEBUG } from './config.js';
import { Snow, Confetti, Shake, FloatTexts, BigText } from './effects.js';
import { Stadium } from './stadium.js';
import { poseFor } from './player-sprite.js';
import { createKeeper, resetKeeper, updateKeeper, drawKeeper, keeperSay, dropNose } from './keepers.js';

const C = CONFIG.elfmeter;
const W = CONFIG.welt.breite;

// Tor (Welt-px)
const G = { l: 36, r: 354, t: 296, b: 424 };
G.w = G.r - G.l;
G.h = G.b - G.t;
G.cx = (G.l + G.r) / 2;
// Netz hinten (perspektivisch kleiner)
const NB = { l: 56, r: 334, t: 311, b: 420 };

const BALL = { x: 195, y: 712, r: 22 };
const SHOOTER = { x: 116, y: 842, h: 215 };
const TEXT_Y = 548;

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOut = (t) => 1 - (1 - t) ** 2;

const TRAINER_SPRUECHE = {
  parade: ['Das üben wir nochmal!', 'Gehalten – Training!', 'Nicht mit mir!'],
  tor: ['Klasse, wie im Training!', 'Super Schuss!', 'Den hätte keiner gehalten!'],
};

export class PenaltyGame {
  /**
   * @param opts.data        players.json
   * @param opts.player      gewählter Spieler
   * @param opts.shooter     PlayerSprite (Feldspieler)
   * @param opts.trainer     PlayerSprite (Torwart mit Trainerfoto)
   * @param opts.onEnd(res)  Spielende
   * @param opts.onHud(h)    { score, label }
   * @param opts.onEvent(name, info)  für Sound (Phase 5)
   */
  constructor({ data, player, shooter, trainer, onEnd, onHud, onEvent }) {
    this.data = data;
    this.player = player;
    this.shooter = shooter;
    this.trainerSprite = trainer;
    this.trainerName = data.trainer?.name ?? 'Trainer';
    this.onEnd = onEnd ?? (() => {});
    this.onHud = onHud ?? (() => {});
    this.onEvent = onEvent ?? (() => {});
    this.letterbox = { top: '#040c1f', bottom: '#2E8B3E' };

    this.stadium = new Stadium({ horizon: 360, standsTop: 168, colors: data.farben, texts: { verein: data.verein, team: data.mannschaft } });
    this.snow = new Snow();
    this.confetti = new Confetti();
    this.shake = new Shake();
    this.floats = new FloatTexts();
    this.big = new BigText();
    this.colors = [data.farben?.primaer ?? '#C8081B', data.farben?.sekundaer ?? '#FFFFFF', data.farben?.gold ?? '#F2C14E'];

    this.time = 0;
    this.score = 0;
    this.levelIndex = 0;
    this.suddenDeath = false;
    this.quote = 0;
    this.streak = 0;
    this.totalShots = 0;
    this.totalGoals = 0;
    this.trainerBeaten = false;
    this.firstShotDone = false;

    this.keeper = createKeeper('schneemann', G.cx, G.b, trainer);
    this.net = { x: 0, y: 0, amp: 0 };
    this.swipe = null;
    this.lastTarget = null;

    this.#startLevel(0, false);
  }

  // ---------------- Ablauf ----------------

  #levelCfg() {
    return C.level[Math.min(this.levelIndex, C.level.length - 1)];
  }

  #startLevel(index, withIntro = true) {
    this.levelIndex = index;
    const cfg = this.#levelCfg();
    this.keeper.type = cfg.typ;
    this.quote = cfg.quote;
    this.shots = []; // 'tor' | 'fehl'
    this.goalsInLevel = 0;
    resetKeeper(this.keeper);
    this.#resetBall();
    if (withIntro) this.#intro();
    this.#hud();
  }

  #intro() {
    const cfg = this.#levelCfg();
    if (this.suddenDeath) {
      this.big.show('Sudden Death!', { size: 52, duration: 2, sub: 'Triff, so oft du kannst!' });
    } else if (cfg.bonus) {
      this.big.show('Bonus-Level!', { size: 54, duration: 2, sub: `Gegen Trainer ${this.trainerName}` });
    } else {
      this.big.show(`Level ${this.levelIndex + 1}`, { size: 60, duration: 1.8, sub: cfg.name });
    }
    this.state = 'intro';
    this.stateT = 0;
    this.onEvent('level', { level: this.levelIndex + 1 });
  }

  #label() {
    const cfg = this.#levelCfg();
    if (this.suddenDeath) return `Sudden Death · Trainer ${this.trainerName}`;
    if (cfg.bonus) return `Bonus · Trainer ${this.trainerName}`;
    return `Level ${this.levelIndex + 1} · ${cfg.name}`;
  }

  #hud() {
    this.onHud({ score: this.score, label: this.#label() });
  }

  #resetBall() {
    this.ball = {
      x: BALL.x, y: BALL.y, s: 1, rot: 0, behind: false, visible: true,
      flight: null, after: null,
    };
    this.outcome = null;
    resetKeeper(this.keeper);
    this.state = 'aim';
    this.stateT = 0;
    this.shooterState = 'stand';
    this.shooterT = 0;
    this.shooterX = SHOOTER.x;
    // Geschenk bei jedem 2. Schuss in einer zufälligen Torecke
    this.gift = null;
    if ((this.totalShots + 1) % C.geschenkJedenSchuss === 0) {
      const left = Math.random() < 0.5;
      const top = Math.random() < 0.5;
      this.gift = {
        x: left ? G.l + 32 : G.r - 32,
        y: top ? G.t + 28 : G.b - 24,
        top,
        hit: false,
        phase: Math.random() * 6,
      };
    }
  }

  started() {
    this.#intro();
  }

  // ---------------- Eingabe ----------------

  pointerDown(p) {
    if (this.state !== 'aim') return;
    if (p.y < G.b + 70) return; // Wischen muss unten beginnen
    this.swipe = { pts: [{ x: p.x, y: p.y, t: this.time }] };
  }

  pointerMove(p) {
    if (!this.swipe) return;
    this.swipe.pts.push({ x: p.x, y: p.y, t: this.time });
    if (this.swipe.pts.length > 60) this.swipe.pts.splice(1, 1);
  }

  pointerUp(p) {
    if (!this.swipe || this.state !== 'aim') {
      this.swipe = null;
      return;
    }
    const pts = this.swipe.pts;
    pts.push({ x: p.x, y: p.y, t: this.time });
    this.swipe = null;

    const a = pts[0], b = pts[pts.length - 1];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < C.minWischLaenge || dy > -10) return; // zu kurz oder nicht nach oben

    // Richtung: Verlängerung der Wischlinie bis zur Torlinie
    const tx = BALL.x + (dx / -dy) * (BALL.y - G.b) * C.zielFaktor;
    // Länge: Höhe
    const frac = (len - C.hoeheStart) / (C.hoeheLatte - C.hoeheStart);
    const ty = frac > C.drueberAb ? G.b - frac * G.h : G.b - Math.max(10, clamp(frac, 0, 2) * G.h);
    // Bogen: größte seitliche Abweichung vom geraden Weg = Effet
    let dev = 0;
    for (const q of pts) {
      const d = ((q.x - a.x) * dy - (q.y - a.y) * dx) / len;
      if (Math.abs(d) > Math.abs(dev)) dev = d;
    }
    const curve = clamp(-dev * 1.2, -C.effetMax, C.effetMax);
    this.#shoot(tx, ty, Math.abs(dev) > 12 ? curve : 0);
  }

  // ---------------- Schuss ----------------

  #shoot(tx, ty, curve) {
    this.state = 'kick';
    this.stateT = 0;
    this.shooterState = 'schuss';
    this.shooterT = 0;
    this.pending = { tx, ty, curve };
    this.firstShotDone = true;
  }

  #launch() {
    const { tx, ty, curve } = this.pending;
    this.lastTarget = { x: tx, y: ty };
    this.onEvent('kick');
    this.outcome = this.#judge(tx, ty);
    this.ball.flight = { sx: BALL.x, sy: BALL.y, tx, ty, curve, t: 0 };
    this.state = 'flight';
    this.stateT = 0;
    this.#keeperDecides(tx, ty);
  }

  /** Was passiert mit dem Ball? Wird beim Abschuss festgelegt, aufgelöst bei Ankunft. */
  #judge(tx, ty) {
    const pw = C.pfostenBreite;
    const nearLeft = Math.abs(tx - G.l) < pw && ty > G.t - pw;
    const nearRight = Math.abs(tx - G.r) < pw && ty > G.t - pw;
    const nearBar = Math.abs(ty - G.t) < pw && tx > G.l - pw && tx < G.r + pw;
    if (nearLeft || nearRight || nearBar) return { kind: 'pfosten', bar: nearBar && !nearLeft && !nearRight };
    if (tx < G.l || tx > G.r) return { kind: 'vorbei' };
    if (ty < G.t) return { kind: 'drueber' };
    return { kind: 'drin' }; // Tor oder Parade – entscheidet der Torwart
  }

  #column(x) {
    return clamp(Math.floor(((x - G.l) / G.w) * 3), 0, 2);
  }

  #keeperDecides(tx, ty) {
    const cfg = this.#levelCfg();
    const k = this.keeper;
    const ballCol = this.#column(tx);
    let col = ballCol;
    if (Math.random() >= this.quote) {
      const others = [0, 1, 2].filter((c) => c !== ballCol);
      col = others[Math.floor(Math.random() * others.length)];
    }
    const colCenter = G.l + (col + 0.5) * (G.w / 3);
    k.targetX = G.cx + clamp(colCenter - G.cx, -cfg.weite, cfg.weite);
    k.dir = Math.sign(k.targetX - G.cx);
    // hoch springen, wenn er den Ball oben vermutet
    k.jump = col === ballCol && ty < G.t + G.h / 2 ? 22 : 6;
    k.delay = rand(C.sprungVerzoegerung[0], C.sprungVerzoegerung[1]);

    if (this.outcome.kind === 'drin') {
      const reach = cfg.hoehe - cfg.hoeheVerlust * Math.abs(k.targetX - G.cx);
      const saved = Math.abs(tx - k.targetX) < cfg.radius && G.b - ty < reach;
      this.outcome.kind = saved ? 'gehalten' : 'tor';
    }
    this.debugKeeper = { x: k.targetX, radius: cfg.radius, reach: cfg.hoehe - cfg.hoeheVerlust * Math.abs(k.targetX - G.cx) };
  }

  /** Ball kommt am Tor an: Ergebnis zeigen und Punkte verteilen. */
  #arrive() {
    const f = this.ball.flight;
    const { tx, ty } = f;
    this.ball.flight = null;
    const kind = this.outcome.kind;
    const k = this.keeper;
    const cfg = this.#levelCfg();
    const goal = kind === 'tor';
    this.totalShots++;
    this.shots.push(goal ? 'tor' : 'fehl');

    if (goal) {
      this.totalGoals++;
      this.goalsInLevel++;
      this.streak++;
      let pts = C.punkte.tor;
      const topCorner = ty < G.t + G.h / 2 && this.#column(tx) !== 1;
      if (topCorner) pts += C.punkte.obereEcke;
      if (this.streak >= C.punkte.serieAb) pts += C.punkte.serieJeTor * (this.streak - (C.punkte.serieAb - 1));
      this.#addScore(pts, tx, ty - 24);
      if (topCorner) this.floats.add('Winkel!', tx, ty - 52, { color: '#ffffff', size: 20 });

      // Geschenk getroffen?
      if (this.gift && Math.hypot(tx - this.gift.x, ty - this.gift.y) < C.geschenkRadius + 10) {
        this.gift.hit = true;
        this.#addScore(C.punkte.geschenk, this.gift.x, this.gift.y - 36, '#ffffff');
        this.confetti.burst(this.gift.x, this.gift.y, { count: 70, colors: ['#F2C14E', '#ffffff', '#1f7a3a', this.colors[0]], power: 300, up: 0 });
        this.onEvent('geschenk');
      }

      this.ball.behind = true;
      this.ball.after = { kind: 'netz', t: 0, x0: tx, y0: ty };
      this.net = { x: tx, y: ty, amp: 1 };
      this.shake.start(7, 0.35);
      this.confetti.burst(W / 2, TEXT_Y + 20, { count: 90, colors: this.colors, power: 380 });
      this.big.show('TOOOR!', { size: 76, duration: 1.4, sub: this.streak >= 3 ? `${this.streak} in Folge!` : '' });
      navigator.vibrate?.(80);
      this.shooterState = 'jubel';
      this.shooterT = 0;
      if (k.type === 'schneemann') dropNose(k, k.x + 7, k.y - 83 * 1.1);
      if (k.type === 'trainer') keeperSay(k, pick(TRAINER_SPRUECHE.tor));
      this.onEvent('tor', { player: this.player, topCorner });
      if (this.suddenDeath) this.quote = Math.min(C.suddenDeathMaxQuote, this.quote + C.suddenDeathPlus);
    } else {
      this.streak = 0;
      this.shooterState = 'traurig';
      this.shooterT = 0;
      if (kind === 'gehalten') {
        const away = Math.sign(tx - k.x) || 1;
        this.ball.after = { kind: 'abpraller', t: 0, x0: tx, y0: ty, x1: tx + away * rand(50, 90), y1: G.b + rand(140, 220), s1: 0.75 };
        this.big.show('Gehalten!', { size: 60, duration: 1.3, stroke: '#0B1D3A' });
        if (k.type === 'weihnachtsmann') {
          keeperSay(k, 'Ho ho ho!');
          this.onEvent('hohoho');
        }
        if (k.type === 'trainer') keeperSay(k, pick(TRAINER_SPRUECHE.parade));
        this.onEvent('gehalten');
      } else if (kind === 'pfosten') {
        this.ball.after = this.outcome.bar
          ? { kind: 'abpraller', t: 0, x0: tx, y0: ty, x1: tx + rand(-40, 40), y1: G.b + rand(80, 160), s1: 0.65 }
          : { kind: 'abpraller', t: 0, x0: tx, y0: ty, x1: tx < G.cx ? tx + rand(30, 70) : tx - rand(30, 70), y1: G.b + rand(150, 230), s1: 0.75 };
        this.big.show(this.outcome.bar ? 'Latte!' : 'Pfosten!', { size: 60, duration: 1.3, stroke: '#0B1D3A' });
        this.shake.start(3, 0.2);
        this.onEvent('pfosten');
      } else {
        this.ball.behind = true;
        const dirX = (tx - BALL.x) * 0.25;
        this.ball.after = { kind: 'weg', t: 0, x0: tx, y0: ty, x1: tx + dirX, y1: ty - 50, s1: 0.3 };
        this.big.show(kind === 'drueber' ? 'Drüber!' : 'Knapp vorbei!', { size: 54, duration: 1.3, stroke: '#0B1D3A' });
        this.onEvent('vorbei');
      }
    }
    this.state = 'result';
    this.stateT = 0;
    this.#hud();
  }

  #addScore(pts, x, y, color) {
    this.score += pts;
    this.floats.add(`+${pts}`, x, y, color ? { color } : undefined);
    this.#hud();
  }

  /** Nach der Rückmeldung: nächster Schuss, nächstes Level oder Ende. */
  #next() {
    const last = this.shots[this.shots.length - 1];
    if (this.suddenDeath) {
      if (last !== 'tor') return this.#finish();
      return this.#resetBall();
    }
    if (this.shots.length < C.schuesseProLevel) return this.#resetBall();

    // Level vorbei
    const cfg = this.#levelCfg();
    if (this.goalsInLevel < C.toreFuerNaechstesLevel) return this.#finish();
    this.#addScore(C.punkte.levelGeschafft, W / 2, TEXT_Y - 70, '#ffffff');
    if (cfg.bonus) {
      this.trainerBeaten = true;
      this.#addScore(C.punkte.trainerBesiegt, W / 2, TEXT_Y - 30);
      this.confetti.burst(W / 2, 200, { count: 140, colors: this.colors, power: 420 });
      this.suddenDeath = true;
      this.#startLevel(this.levelIndex); // gleicher Torwart (Trainer)
      this.quote = cfg.quote;
      this.#hud();
      return;
    }
    this.confetti.burst(W / 2, 200, { count: 80, colors: this.colors, power: 360 });
    this.onEvent('levelGeschafft');
    this.#startLevel(this.levelIndex + 1);
  }

  #finish() {
    this.state = 'over';
    this.stateT = 0;
    this.big.show('Abpfiff!', { size: 62, duration: 1.6, stroke: '#0B1D3A' });
    this.onEvent('ende');
  }

  // ---------------- Update ----------------

  idle(dt) {
    this.time += dt;
    this.snow.update(dt);
    this.big.update(dt);
  }

  update(dt) {
    this.time += dt;
    this.stateT += dt;
    this.shooterT += dt;
    this.snow.update(dt);
    this.confetti.update(dt);
    this.shake.update(dt);
    this.floats.update(dt);
    this.big.update(dt);
    if (this.gift) this.gift.phase += dt;
    this.net.amp = Math.max(0, this.net.amp - dt * 1.6);

    const k = this.keeper;
    if (this.state === 'flight' || this.state === 'result') {
      if (!k.diving && this.state === 'flight' && this.stateT >= k.delay && k.targetX !== k.homeX) k.diving = true;
      if (!k.diving && this.state === 'flight' && this.stateT >= k.delay && k.targetX === k.homeX) {
        k.diving = true; // bleibt stehen, geht leicht in die Knie
      }
    }
    updateKeeper(k, dt, C.sprungDauer);

    switch (this.state) {
      case 'intro':
        if (this.stateT > 1.4) {
          this.state = 'aim';
          this.stateT = 0;
        }
        break;
      case 'kick': {
        // Schütze läuft an und schießt: Ball geht bei 55 % der Bewegung los
        const p = this.stateT / 0.3;
        this.shooterX = lerp(SHOOTER.x, SHOOTER.x + 34, Math.min(1, p));
        if (p >= 0.55) this.#launch();
        break;
      }
      case 'flight': {
        const f = this.ball.flight;
        f.t = Math.min(1, f.t + dt / C.flugzeit);
        const t = f.t;
        // Bezierkurve mit Effet
        const mx = (f.sx + f.tx) / 2 + f.curve * 1.6;
        const my = (f.sy + f.ty) / 2;
        this.ball.x = (1 - t) ** 2 * f.sx + 2 * (1 - t) * t * mx + t * t * f.tx;
        this.ball.y = (1 - t) ** 2 * f.sy + 2 * (1 - t) * t * my + t * t * f.ty;
        this.ball.s = lerp(C.ballStartGroesse, C.ballZielGroesse, easeOut(t));
        this.ball.rot += dt * 18;
        if (t >= 1) this.#arrive();
        break;
      }
      case 'result':
        this.#updateAfter(dt);
        if (this.stateT > 1.6) this.#next();
        break;
      case 'over':
        this.#updateAfter(dt);
        if (this.stateT > 1.8) {
          this.state = 'done';
          this.onEnd({
            spiel: 'elfmeter',
            punkte: this.score,
            tore: this.totalGoals,
            schuesse: this.totalShots,
            level: this.suddenDeath ? 'Sudden Death' : this.#levelCfg().bonus ? 'Bonus-Level' : `Level ${this.levelIndex + 1}`,
            trainerBezwinger: this.trainerBeaten,
          });
        }
        break;
      default:
        break;
    }
  }

  #updateAfter(dt) {
    const a = this.ball.after;
    if (!a) return;
    a.t += dt;
    const b = this.ball;
    if (a.kind === 'netz') {
      // ins Netz, dann runterfallen
      if (a.t < 0.2) {
        const p = a.t / 0.2;
        b.x = lerp(a.x0, G.cx + (a.x0 - G.cx) * 0.92, p);
        b.y = lerp(a.y0, a.y0 + 4, p);
        b.s = lerp(C.ballZielGroesse, C.ballZielGroesse * 0.88, p);
      } else {
        const p = Math.min(1, (a.t - 0.2) / 0.45);
        const ground = NB.b - 8;
        b.y = lerp(b.y, ground, p * p);
      }
    } else {
      const dur = a.kind === 'weg' ? 0.45 : 0.55;
      const p = Math.min(1, a.t / dur);
      b.x = lerp(a.x0, a.x1, easeOut(p));
      b.y = lerp(a.y0, a.y1, p) - Math.sin(p * Math.PI) * (a.kind === 'weg' ? 0 : 50);
      b.s = lerp(C.ballZielGroesse, a.s1, p);
      b.rot += dt * 10;
      if (a.kind === 'weg') b.alpha = 1 - p;
    }
  }

  // ---------------- Zeichnen ----------------

  draw(ctx, view, time) {
    ctx.save();
    this.shake.apply(ctx);
    this.stadium.draw(ctx, this.time, view.scale * view.dpr);
    this.#drawPitch(ctx);
    this.#drawNet(ctx);
    if (this.gift && !this.gift.hit) this.#drawGift(ctx, this.gift);
    if (this.ball.behind) this.#drawBall(ctx);
    drawKeeper(ctx, this.keeper, this.time);
    this.#drawGoalFrame(ctx);
    if (!this.ball.behind) {
      this.#drawBallShadow(ctx);
    }
    // Schütze (von hinten)
    const pose = this.shooterState === 'schuss'
      ? poseFor('schuss', this.shooterT, { progress: Math.min(1, this.shooterT / 0.3) })
      : poseFor(this.shooterState, this.shooterT);
    this.shooter.draw(ctx, this.shooterX, SHOOTER.y, SHOOTER.h, { pose, view: 'back' });
    if (!this.ball.behind) this.#drawBall(ctx);

    this.#drawSwipe(ctx);
    if (this.state === 'aim' && !this.firstShotDone) this.#drawHint(ctx);
    this.snow.draw(ctx, W, CONFIG.welt.hoehe);
    this.confetti.draw(ctx);
    this.floats.draw(ctx);
    this.#drawShotBar(ctx, view);
    this.big.draw(ctx, W / 2, TEXT_Y);
    if (DEBUG) this.#drawDebug(ctx);
    ctx.restore();
  }

  #drawPitch(ctx) {
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    // Torlinie
    ctx.moveTo(0, G.b + 1);
    ctx.lineTo(W, G.b + 1);
    // Torraum (perspektivisch)
    ctx.moveTo(G.l - 22, G.b + 1);
    ctx.lineTo(G.l - 36, G.b + 52);
    ctx.lineTo(G.r + 36, G.b + 52);
    ctx.lineTo(G.r + 22, G.b + 1);
    // Strafraum
    ctx.moveTo(-10, G.b + 155);
    ctx.lineTo(W + 10, G.b + 155);
    ctx.stroke();
    // Elfmeterpunkt
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.ellipse(BALL.x, BALL.y + 16, 9, 4, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  #drawNet(ctx) {
    // dunkler Torraum
    ctx.fillStyle = 'rgba(4,12,31,0.35)';
    ctx.fillRect(G.l, G.t, G.w, G.h);
    const n = this.net;
    // Netzpunkt verschieben, wenn der Ball einschlägt (Ausbeulen)
    const warp = (x, y) => {
      if (n.amp <= 0) return [x, y];
      const d = Math.hypot(x - n.x, y - n.y);
      const f = n.amp * Math.exp(-(d * d) / (2 * 38 * 38)) * 0.45;
      return [x + (n.x - x) * f, y + (n.y - y) * f + f * 10];
    };
    ctx.strokeStyle = 'rgba(255,255,255,0.38)';
    ctx.lineWidth = 1;
    // Rückwand: Gitter
    const cols = 18, rows = 7;
    ctx.beginPath();
    for (let i = 0; i <= cols; i++) {
      const x = lerp(NB.l, NB.r, i / cols);
      for (let j = 0; j <= rows; j++) {
        const y = lerp(NB.t, NB.b, j / rows);
        const [wx, wy] = warp(x, y);
        if (j === 0) ctx.moveTo(wx, wy);
        else ctx.lineTo(wx, wy);
      }
    }
    for (let j = 0; j <= rows; j++) {
      const y = lerp(NB.t, NB.b, j / rows);
      for (let i = 0; i <= cols; i++) {
        const x = lerp(NB.l, NB.r, i / cols);
        const [wx, wy] = warp(x, y);
        if (i === 0) ctx.moveTo(wx, wy);
        else ctx.lineTo(wx, wy);
      }
    }
    // Seitennetze und Dach
    for (let j = 0; j <= 5; j++) {
      const u = j / 5;
      ctx.moveTo(G.l, lerp(G.t, G.b, u));
      ctx.lineTo(NB.l, lerp(NB.t, NB.b, u));
      ctx.moveTo(G.r, lerp(G.t, G.b, u));
      ctx.lineTo(NB.r, lerp(NB.t, NB.b, u));
    }
    for (let i = 0; i <= 12; i++) {
      const u = i / 12;
      ctx.moveTo(lerp(G.l, G.r, u), G.t);
      ctx.lineTo(lerp(NB.l, NB.r, u), NB.t);
    }
    ctx.stroke();
  }

  #drawGoalFrame(ctx) {
    const pw = 7;
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(G.l - pw / 2 + 3, G.t - pw / 2 + 3, pw, G.h + pw / 2);
    ctx.fillRect(G.r - pw / 2 + 3, G.t - pw / 2 + 3, pw, G.h + pw / 2);
    const grad = ctx.createLinearGradient(0, G.t - 4, 0, G.t + 4);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(1, '#d6dde8');
    ctx.fillStyle = '#f4f7fb';
    ctx.fillRect(G.l - pw / 2, G.t - pw / 2, pw, G.h + pw / 2);
    ctx.fillRect(G.r - pw / 2, G.t - pw / 2, pw, G.h + pw / 2);
    ctx.fillStyle = grad;
    ctx.fillRect(G.l - pw / 2, G.t - pw / 2, G.w + pw, pw);
    // Schnee auf der Latte
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(G.l - 4, G.t - pw / 2 - 3.5, G.w + 8, 5, 2.5);
    ctx.fill();
  }

  #drawGift(ctx, g) {
    const swing = g.top ? Math.sin(g.phase * 2.2) * 0.12 : 0;
    ctx.save();
    if (g.top) {
      // an einer Schnur an der Latte
      ctx.translate(g.x, G.t);
      ctx.rotate(swing);
      ctx.strokeStyle = '#F2C14E';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, g.y - G.t - 13);
      ctx.stroke();
      ctx.translate(0, g.y - G.t);
    } else {
      ctx.translate(g.x, g.y);
    }
    const s = 26;
    const glow = 0.5 + 0.5 * Math.sin(g.phase * 5);
    ctx.shadowColor = `rgba(242,193,78,${0.5 + glow * 0.5})`;
    ctx.shadowBlur = 14;
    ctx.fillStyle = '#1f7a3a';
    ctx.fillRect(-s / 2, -s / 2 + 3, s, s - 3);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#2a9a4b';
    ctx.fillRect(-s / 2 - 2, -s / 2, s + 4, 7);
    ctx.fillStyle = '#F2C14E';
    ctx.fillRect(-2.5, -s / 2, 5, s);
    ctx.fillRect(-s / 2 - 2, -s / 2 + 8, s + 4, 4);
    // Schleife
    ctx.beginPath();
    ctx.ellipse(-6, -s / 2 - 3, 6, 4, -0.5, 0, Math.PI * 2);
    ctx.ellipse(6, -s / 2 - 3, 6, 4, 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  #drawBallShadow(ctx) {
    const b = this.ball;
    const f = b.flight;
    const t = f ? f.t : 0;
    const sy = lerp(BALL.y + BALL.r * 0.75, G.b + 2, easeOut(t));
    const s = b.s;
    ctx.fillStyle = `rgba(0,0,0,${0.3 - t * 0.12})`;
    ctx.beginPath();
    ctx.ellipse(b.x + 3, sy, BALL.r * s * 0.95, BALL.r * s * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  #drawBall(ctx) {
    const b = this.ball;
    if (!b.visible) return;
    const r = BALL.r * b.s;
    ctx.save();
    ctx.globalAlpha = b.alpha ?? 1;
    ctx.translate(b.x, b.y);
    const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(1, '#cfd6e0');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    // Flecken (drehen sich)
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.rotate(b.rot);
    ctx.fillStyle = '#1b1b1b';
    pentagon(ctx, 0, 0, r * 0.36);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      pentagon(ctx, Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.95, r * 0.3, a);
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = Math.max(1, r * 0.06);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  #drawSwipe(ctx) {
    if (!this.swipe || this.swipe.pts.length < 2) return;
    const pts = this.swipe.pts;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 1; i < pts.length; i++) {
      const u = i / pts.length;
      ctx.strokeStyle = `rgba(255,255,255,${0.15 + u * 0.6})`;
      ctx.lineWidth = 4 + u * 10;
      ctx.beginPath();
      ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
      ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();
    }
  }

  /** Zeigt vor dem ersten Schuss, wie gewischt wird (ohne Text). */
  #drawHint(ctx) {
    if (this.stateT < 0.6) return;
    const t = ((this.stateT - 0.6) % 1.6) / 1.6;
    const p = Math.min(1, t / 0.6);
    const x = lerp(BALL.x, BALL.x + 40, easeOut(p));
    const y = lerp(BALL.y, BALL.y - 210, easeOut(p));
    const alpha = t < 0.75 ? 1 : 1 - (t - 0.75) * 4;
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha) * 0.9;
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.setLineDash([2, 14]);
    ctx.beginPath();
    ctx.moveTo(BALL.x, BALL.y);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = '44px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText('👆', x + 4, y - 4);
    ctx.restore();
  }

  #drawShotBar(ctx, view) {
    const y = Math.min(762, view.visBottom - 30);
    const r = 11;
    if (this.suddenDeath) {
      const n = this.shots.filter((s) => s === 'tor').length;
      ctx.font = '700 22px Fredoka, system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.strokeText(`⚽ × ${n}`, W - 18, y);
      ctx.fillStyle = '#fff';
      ctx.fillText(`⚽ × ${n}`, W - 18, y);
      return;
    }
    const n = C.schuesseProLevel;
    const x0 = W - 18 - (n - 1) * 30 - r;
    ctx.fillStyle = 'rgba(4,12,31,0.45)';
    ctx.beginPath();
    ctx.roundRect(x0 - r - 8, y - r - 7, (n - 1) * 30 + r * 2 + 16, r * 2 + 14, r + 7);
    ctx.fill();
    for (let i = 0; i < n; i++) {
      const s = this.shots[i];
      const cx = x0 + i * 30;
      ctx.fillStyle = s === 'tor' ? '#3ccf5a' : s === 'fehl' ? '#e23b3b' : 'rgba(255,255,255,0.25)';
      ctx.strokeStyle = s ? '#ffffff' : 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (i === this.shots.length && this.state === 'aim') {
        ctx.strokeStyle = '#F2C14E';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx, y, r + 3 + Math.sin(this.time * 6) * 1.5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  #drawDebug(ctx) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,0,0.8)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(G.l + (G.w / 3) * i, G.t);
      ctx.lineTo(G.l + (G.w / 3) * i, G.b);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(G.l, G.t + G.h / 2);
    ctx.lineTo(G.r, G.t + G.h / 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,0,255,0.8)';
    ctx.strokeRect(G.l - C.pfostenBreite, G.t - C.pfostenBreite, G.w + C.pfostenBreite * 2, G.h + C.pfostenBreite);
    ctx.strokeRect(G.l + C.pfostenBreite, G.t + C.pfostenBreite, G.w - C.pfostenBreite * 2, G.h - C.pfostenBreite);
    if (this.debugKeeper) {
      const d = this.debugKeeper;
      ctx.fillStyle = 'rgba(0,200,255,0.25)';
      ctx.fillRect(d.x - d.radius, G.b - d.reach, d.radius * 2, d.reach);
    }
    if (this.lastTarget) {
      ctx.fillStyle = '#ff0';
      ctx.beginPath();
      ctx.arc(this.lastTarget.x, this.lastTarget.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ff0';
    ctx.font = '12px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`Quote ${Math.round(this.quote * 100)}%  ${this.outcome?.kind ?? ''}`, 8, 120);
    ctx.restore();
  }

  destroy() {}
}

function pentagon(ctx, x, y, r, rot = 0) {
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = rot + (i / 5) * Math.PI * 2 - Math.PI / 2;
    const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}
