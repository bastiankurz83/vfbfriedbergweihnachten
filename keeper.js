// Spiel 2: Torwart-Challenge.
// Blick von hinter dem Tor: Das Kind steht auf der Linie, im Feld schießen Wichtel und Schneemänner.
// Tippen = hechten, Ziehen = Torwart folgt dem Finger.

import { CONFIG, DEBUG } from './config.js';
import { Snow, Confetti, Shake, FloatTexts, BigText } from './effects.js';
import { Stadium } from './stadium.js';
import { poseFor, POSES } from './player-sprite.js';

const C = CONFIG.torwart;
const W = CONFIG.welt.breite;

// Torrahmen (vorn, nah an der Kamera) = Ebene, an der die Objekte ankommen
const G = { l: 26, r: 364, t: 318, b: 724 };
const HOME = { x: 195, y: 596 };          // Handschuh-Position in Grundstellung
const KH = 236;                           // Größe der Torwart-Figur
const HORIZON = 392;
const SHOOTER_Y = 470;
const SHOOTERS = [78, 136, 195, 254, 312];
const R = 30;                             // Grundradius eines Objekts in der Torebene
const S0 = 0.14;                          // Startgröße in der Ferne
const TEXT_Y = 440;

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const PARADE_TEXTE = ['Super gehalten!', 'Klasse!', 'Wahnsinn!'];

export class KeeperGame {
  /**
   * @param opts.data, opts.player, opts.keeper (PlayerSprite Variante 'torwart')
   * @param opts.onEnd, opts.onHud, opts.onEvent  wie beim Elfmeterschießen
   */
  constructor({ data, player, keeper, onEnd, onHud, onEvent }) {
    this.data = data;
    this.player = player;
    this.sprite = keeper;
    this.onEnd = onEnd ?? (() => {});
    this.onHud = onHud ?? (() => {});
    this.onEvent = onEvent ?? (() => {});
    this.letterbox = { top: '#040c1f', bottom: '#2E8B3E' };
    this.colors = [data.farben?.primaer ?? '#C8081B', data.farben?.sekundaer ?? '#FFFFFF', data.farben?.gold ?? '#F2C14E'];

    this.stadium = new Stadium({ horizon: HORIZON, standsTop: 196, colors: data.farben, texts: { verein: data.verein, team: data.mannschaft } });
    this.snow = new Snow();
    this.confetti = new Confetti();
    this.shake = new Shake();
    this.floats = new FloatTexts();
    this.big = new BigText();

    this.time = 0;          // Spielzeit nach dem Anpfiff
    this.anim = 0;          // Animationszeit (läuft auch im Countdown)
    this.score = 0;
    this.lives = C.leben;
    this.saves = 0;
    this.streak = 0;
    this.stage = 0;
    this.spawnTimer = 0;
    this.objects = [];
    this.trail = [];
    this.flash = 0;
    this.net = { x: 0, y: 0, amp: 0 };
    this.state = 'wait';
    this.paradeText = 0;
    this.lastShooter = -1;
    this.shooterKick = SHOOTERS.map(() => 0);

    // Torwart-Steuerung
    this.hand = { ...HOME };
    this.handTarget = { ...HOME };
    this.holding = false;
    this.releaseT = 0;
    this.lifeShards = [];
    this.#hud();
  }

  started() {
    this.state = 'play';
    const st = C.stufen[0];
    this.spawnTimer = st.abstand - 1.0; // erster Schuss nach ca. 1 s
  }

  #hud() {
    const label = `Stufe ${this.stage + 1}` + (this.streak >= C.serieAb ? ` · Serie ×${C.serieFaktor}` : '');
    this.onHud({ score: this.score, label });
  }

  // ---------------- Eingabe ----------------

  #clampHand(p) {
    return { x: clamp(p.x, G.l + 10, G.r - 10), y: clamp(p.y, G.t + 10, G.b - 20) };
  }

  pointerDown(p) {
    if (this.state !== 'play') return;
    this.holding = true;
    this.handTarget = this.#clampHand(p);
  }

  pointerMove(p) {
    if (!this.holding) return;
    this.handTarget = this.#clampHand(p);
  }

  pointerUp() {
    if (!this.holding) return;
    this.holding = false;
    this.releaseT = C.halteZeit;
  }

  // ---------------- Ablauf ----------------

  #stageCfg() {
    let idx = 0;
    C.stufen.forEach((s, i) => {
      if (this.time >= s.ab) idx = i;
    });
    const s = { ...C.stufen[idx] };
    if (idx === C.stufen.length - 1) {
      const steps = Math.floor((this.time - s.ab) / C.stufe4Alle);
      s.flug = Math.max(C.minFlug, s.flug - steps * C.stufe4Schneller);
    }
    return { idx, ...s };
  }

  #pickType() {
    const avail = Object.entries(C.objekte).filter(([, o]) => this.stage + 1 >= o.abStufe);
    const sum = avail.reduce((a, [, o]) => a + o.anteil, 0);
    let r = Math.random() * sum;
    for (const [type, o] of avail) {
      r -= o.anteil;
      if (r <= 0) return type;
    }
    return 'ball';
  }

  #spawn(flight) {
    const type = this.#pickType();
    const cfg = C.objekte[type];
    // Schütze wählen (nicht zweimal hintereinander derselbe)
    let i;
    do i = Math.floor(Math.random() * SHOOTERS.length);
    while (i === this.lastShooter && SHOOTERS.length > 1);
    this.lastShooter = i;
    this.shooterKick[i] = 0.35;
    // Ziel im Tor, nicht zu nah an einem anderen Objekt in der Luft
    let tx, ty, tries = 0;
    do {
      tx = rand(G.l + 48, G.r - 48);
      ty = rand(G.t + 48, G.b - 44);
      tries++;
    } while (tries < 8 && this.objects.some((o) => o.phase === 'flug' && Math.hypot(o.tx - tx, o.ty - ty) < 120));
    this.objects.push({
      type, cfg,
      sx: SHOOTERS[i], sy: SHOOTER_Y - 8,
      tx, ty,
      arc: rand(20, 80),
      dur: flight * cfg.tempo,
      p: 0,
      x: SHOOTERS[i], y: SHOOTER_Y - 8, s: S0,
      rot: rand(0, Math.PI * 2),
      spin: rand(-8, 8),
      phase: 'flug', t: 0, alpha: 1,
    });
    this.onEvent('schuss', { type });
  }

  update(dt) {
    this.anim += dt;
    this.snow.update(dt);
    this.confetti.update(dt);
    this.shake.update(dt);
    this.floats.update(dt);
    this.big.update(dt);
    this.flash = Math.max(0, this.flash - dt * 2);
    this.net.amp = Math.max(0, this.net.amp - dt * 1.5);
    this.shooterKick = this.shooterKick.map((k) => Math.max(0, k - dt));

    // Torwart bewegen
    if (!this.holding && this.releaseT > 0) {
      this.releaseT -= dt;
      if (this.releaseT <= 0) this.handTarget = { ...HOME };
    }
    const k = 1 - Math.exp(-dt / (C.hechtZeit / 3));
    this.hand.x += (this.handTarget.x - this.hand.x) * k;
    this.hand.y += (this.handTarget.y - this.hand.y) * k;

    if (this.state === 'play') {
      this.time += dt;
      const st = this.#stageCfg();
      if (st.idx !== this.stage) {
        this.stage = st.idx;
        this.big.show(`Stufe ${this.stage + 1}!`, { size: 58, duration: 1.3, stroke: '#0B1D3A' });
        this.onEvent('stufe', { stufe: this.stage + 1 });
        this.#hud();
      }
      this.spawnTimer += dt;
      const inAir = this.objects.filter((o) => o.phase === 'flug').length;
      if (this.spawnTimer >= st.abstand && inAir < st.gleichzeitig) {
        this.spawnTimer = 0;
        this.#spawn(st.flug);
      }
    }

    for (const o of this.objects) this.#updateObject(o, dt);
    this.objects = this.objects.filter((o) => o.phase !== 'weg');

    // Glitzerspur
    for (const t of this.trail) t.life -= dt;
    this.trail = this.trail.filter((t) => t.life > 0);
    for (const s of this.lifeShards) s.t += dt;

    if (this.state === 'over') {
      this.overT += dt;
      if (this.overT > 2 && !this.ended) {
        this.ended = true;
        this.onEnd({
          spiel: 'torwart',
          punkte: Math.max(0, this.score),
          paraden: this.saves,
          stufe: this.stage + 1,
          zeit: Math.round(this.time),
        });
      }
    }
  }

  idle(dt) {
    this.anim += dt;
    this.snow.update(dt);
    this.big.update(dt);
  }

  #updateObject(o, dt) {
    o.t += dt;
    o.rot += o.spin * dt;
    if (o.phase === 'flug') {
      o.p = Math.min(1, o.p + dt / o.dur);
      const p = o.p;
      // Perspektive: gleichmäßige Bewegung in der Tiefe → Größe wächst wie 1/Entfernung
      const z = 1 / S0 + (1 - 1 / S0) * p;
      o.s = 1 / z;
      const f = (o.s - S0) / (1 - S0);
      o.x = lerp(o.sx, o.tx, f);
      o.y = lerp(o.sy, o.ty, f) - Math.sin(p * Math.PI) * o.arc * o.s;
      if (o.type === 'geschenk') o.wobble = Math.sin(o.t * 9) * 0.35;
      if (o.type === 'gold' && Math.random() < 0.9) {
        this.trail.push({ x: o.x + rand(-6, 6) * o.s, y: o.y + rand(-6, 6) * o.s, life: 0.45, r: rand(1.5, 3.5) * (0.5 + o.s) });
      }
      if (p >= 1) this.#arrive(o);
    } else if (o.phase === 'abgewehrt') {
      o.vy += 700 * dt;
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      o.s = Math.max(0.3, o.s - dt * 1.2);
      o.alpha = Math.max(0, 1 - o.t / 0.6);
      if (o.t > 0.6) o.phase = 'weg';
    } else if (o.phase === 'tor') {
      // fliegt ins Netz (Richtung Kamera) und fällt herunter
      const p = Math.min(1, o.t / 0.35);
      o.s = lerp(1, 1.35, p);
      o.y += 120 * dt * p;
      o.alpha = 1 - Math.max(0, (o.t - 0.35) / 0.3);
      if (o.t > 0.65) o.phase = 'weg';
    }
  }

  /** Objekt erreicht die Torlinie: gehalten oder drin? */
  #arrive(o) {
    const d = Math.hypot(this.hand.x - o.tx, this.hand.y - o.ty);
    const caught = d < C.fangRadius && this.state === 'play';
    o.t = 0;
    if (caught) {
      if (o.type === 'kohle') {
        this.score += o.cfg.punkte;
        this.streak = 0;
        this.floats.add(`${o.cfg.punkte}`, o.tx, o.ty - 40, { color: '#ff6b6b', size: 28 });
        this.big.show('Igitt, Kohle!', { size: 44, duration: 1.1, stroke: '#333' });
        this.confetti.burst(o.tx, o.ty, { count: 18, colors: ['#222', '#444', '#666'], power: 140, up: 0 });
        o.phase = 'weg';
        this.onEvent('kohle');
      } else {
        this.saves++;
        this.streak++;
        const mult = this.streak >= C.serieAb ? C.serieFaktor : 1;
        const pts = o.cfg.punkte * mult;
        this.score += pts;
        this.floats.add(`+${pts}`, o.tx, o.ty - 40, mult > 1 ? { color: '#ffffff' } : undefined);
        this.big.show(PARADE_TEXTE[this.paradeText++ % PARADE_TEXTE.length], { size: 46, duration: 0.9, stroke: '#0B1D3A' });
        if (o.type === 'schneeball') {
          this.confetti.puff(o.tx, o.ty, 30);
          o.phase = 'weg';
        } else {
          o.phase = 'abgewehrt';
          o.vx = (o.tx - this.hand.x) * 5 + rand(-120, 120);
          o.vy = -rand(380, 520);
        }
        if (o.type === 'gold') {
          this.confetti.burst(o.tx, o.ty, { count: 50, colors: ['#F2C14E', '#fff3b0', '#ffffff'], power: 300, up: 0 });
          this.onEvent('gold');
        } else if (o.type === 'geschenk') {
          this.confetti.burst(o.tx, o.ty, { count: 30, colors: ['#1f7a3a', '#F2C14E', this.colors[0]], power: 220, up: 0 });
        }
        if (this.streak === C.serieAb) this.big.show(`Serie ×${C.serieFaktor}!`, { size: 54, duration: 1.2 });
        this.onEvent('parade', { type: o.type, streak: this.streak, player: this.player });
      }
    } else {
      o.phase = 'tor';
      if (o.type === 'kohle') {
        this.floats.add('Gut aufgepasst!', o.tx, o.ty - 30, { color: '#7CFC9A', size: 22 });
        this.onEvent('kohleDrin');
      } else if (this.state === 'play') {
        this.net = { x: o.tx, y: o.ty, amp: 1 };
        this.streak = 0;
        if (o.cfg.lebenWeg) {
          this.lives--;
          this.flash = 1;
          this.shake.start(6, 0.3);
          navigator.vibrate?.(120);
          const pos = this.#lifePos(this.lives);
          this.lifeShards.push({ x: pos.x, y: pos.y, t: 0 });
          this.confetti.burst(pos.x, pos.y, { count: 22, colors: [this.colors[0], '#F2C14E', '#ffffff'], power: 170, up: 0 });
          this.onEvent('gegentor', { type: o.type });
          if (this.lives <= 0) this.#gameOver();
        } else {
          this.onEvent('goldVerpasst');
        }
      }
    }
    this.#hud();
  }

  #gameOver() {
    this.state = 'over';
    this.overT = 0;
    this.holding = false;
    this.handTarget = { ...HOME };
    this.big.show('Abpfiff!', { size: 62, duration: 1.8, stroke: '#0B1D3A' });
    this.onEvent('ende');
    // restliche Objekte ausblenden
    for (const o of this.objects) if (o.phase === 'flug') { o.phase = 'abgewehrt'; o.t = 0; o.vx = 0; o.vy = -100; }
  }

  // ---------------- Zeichnen ----------------

  draw(ctx, view) {
    this.view = view;
    ctx.save();
    this.shake.apply(ctx);
    this.stadium.draw(ctx, this.anim, view.scale * view.dpr);
    this.#drawPitch(ctx);
    this.#drawShooters(ctx);
    // Bodenmarkierung und Schatten zeigen früh, wo das Objekt ankommt
    for (const o of this.objects) if (o.phase === 'flug') this.#drawLanding(ctx, o);
    this.#drawKeeper(ctx);
    for (const t of this.trail) {
      ctx.globalAlpha = t.life / 0.45;
      ctx.fillStyle = '#ffe58a';
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // weiter entfernte Objekte zuerst
    const sorted = [...this.objects].sort((a, b) => a.s - b.s);
    for (const o of sorted) this.#drawObject(ctx, o);
    this.#drawNetAndFrame(ctx);
    this.snow.draw(ctx, W, CONFIG.welt.hoehe);
    this.confetti.draw(ctx);
    this.floats.draw(ctx);
    this.#drawLives(ctx, view);
    this.big.draw(ctx, W / 2, TEXT_Y);
    if (DEBUG) this.#drawDebug(ctx);
    ctx.restore();
    if (this.flash > 0) this.#drawFlash(ctx, view);
  }

  #drawPitch(ctx) {
    // Linien in Perspektive (Fluchtpunkt hinter dem Horizont)
    const vp = { x: 195, y: 250 };
    const toward = (x, y, t) => [lerp(x, vp.x, t), lerp(y, vp.y, t)];
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    // Torlinie
    ctx.moveTo(-10, G.b);
    ctx.lineTo(W + 10, G.b);
    // Torraum
    const ta = 0.42;
    let [x1, y1] = toward(-40, G.b, ta);
    let [x2, y2] = toward(W + 40, G.b, ta);
    ctx.moveTo(-40, G.b); ctx.lineTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(W + 40, G.b);
    // Strafraum
    const pa = 0.62;
    [x1, y1] = toward(-260, G.b, pa);
    [x2, y2] = toward(W + 260, G.b, pa);
    ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
    ctx.stroke();
    // Elfmeterpunkt
    const [px, py] = toward(195, G.b, 0.54);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.ellipse(px, py, 5, 2, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  #drawShooters(ctx) {
    SHOOTERS.forEach((x, i) => {
      const kick = this.shooterKick[i];
      const hop = kick > 0 ? Math.sin((kick / 0.35) * Math.PI) * 6 : Math.abs(Math.sin(this.anim * 3 + i)) * 1.5;
      if (i % 2 === 0) drawElf(ctx, x, SHOOTER_Y - hop, kick > 0);
      else drawMiniSnowman(ctx, x, SHOOTER_Y - hop, kick > 0, this.anim + i);
    });
  }

  #drawLanding(ctx, o) {
    const f = (o.s - S0) / (1 - S0);
    // Schatten auf dem Boden unter dem Objekt
    const gy = lerp(SHOOTER_Y, G.b, f);
    ctx.fillStyle = `rgba(0,0,0,${0.18 + f * 0.2})`;
    ctx.beginPath();
    ctx.ellipse(o.x, gy, R * o.s * 0.9, R * o.s * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
    // Markierung auf der Torlinie, wo es ankommt (wird deutlicher)
    const pulse = 0.5 + 0.5 * Math.sin(this.anim * 10);
    const color = o.type === 'kohle' ? '80,80,80' : o.type === 'gold' ? '242,193,78' : '255,255,255';
    ctx.strokeStyle = `rgba(${color},${0.2 + o.p * 0.45 + pulse * 0.1})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(o.tx, G.b - 4, 26, 7, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  #keeperPose() {
    const h = this.hand;
    const dx = h.x - HOME.x;
    const up = HOME.y - h.y; // > 0: höher als Grundstellung
    const t = this.anim;
    const dive = clamp((Math.abs(dx) - 55) / 110, 0, 1);
    const dir = Math.sign(dx) || 1;
    const moved = Math.hypot(dx, up) > 25;

    let pose, feetY, x;
    if (dive > 0) {
      pose = poseFor('hecht', t, { progress: dive, dir });
      pose.lift = 0;
      // Hüfte ungefähr auf Höhe der Hände, Körper zur Mitte versetzt
      x = lerp(HOME.x + dx * 0.5, h.x - dir * 0.52 * KH, dive);
      feetY = lerp(clamp(h.y + 0.62 * KH, G.b - 90, G.b), clamp(h.y + 0.3 * KH, G.t + 0.5 * KH, G.b), dive);
    } else if (up > 45) {
      pose = { ...POSES.jubel, lArm: [165, -10], rArm: [165, -10], reach: 1.25 };
      x = HOME.x + dx * 0.6;
      feetY = clamp(h.y + 0.9 * KH, G.b - 120, G.b);
    } else if (moved) {
      pose = poseFor('fangen', t);
      x = HOME.x + dx * 0.75;
      feetY = clamp(h.y + 0.62 * KH, G.b - 60, G.b);
    } else {
      pose = poseFor('bereit', t);
      x = HOME.x + dx * 0.8;
      feetY = G.b;
    }
    return { pose, x, feetY };
  }

  #drawKeeper(ctx) {
    const { pose, x, feetY } = this.#keeperPose();
    // Schatten bleibt auf dem Boden
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(x, G.b, 52, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    this.sprite.draw(ctx, x, feetY, KH, { pose, view: 'back', shadow: false, armsFront: true });
    // Fangzone dezent anzeigen, solange der Finger auf dem Display ist
    if (this.holding) {
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 8]);
      ctx.beginPath();
      ctx.arc(this.hand.x, this.hand.y, C.fangRadius * 0.8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  #drawObject(ctx, o) {
    const r = R * o.s;
    ctx.save();
    ctx.globalAlpha = o.alpha;
    ctx.translate(o.x, o.y);
    switch (o.type) {
      case 'ball':
        drawBall(ctx, r, o.rot);
        break;
      case 'schneeball':
        drawSnowball(ctx, r * 0.9, o.rot);
        break;
      case 'geschenk':
        ctx.rotate(o.wobble ?? 0);
        drawPresent(ctx, r * 1.05);
        break;
      case 'gold':
        drawGoldBall(ctx, r, o.rot, this.anim);
        break;
      case 'kohle':
        ctx.rotate(o.rot * 0.3);
        drawCoal(ctx, r * 0.9);
        break;
      default:
        break;
    }
    ctx.restore();
  }

  #drawNetAndFrame(ctx) {
    // Netz liegt zwischen Kamera und Torwart: nur ganz zart zeichnen
    const n = this.net;
    const warp = (x, y) => {
      if (n.amp <= 0) return [x, y];
      const d = Math.hypot(x - n.x, y - n.y);
      const f = n.amp * Math.exp(-(d * d) / (2 * 60 * 60));
      // beult zur Kamera hin aus = Maschen werden größer
      return [x + (x - n.x) * f * 0.35, y + (y - n.y) * f * 0.35 + f * 8];
    };
    ctx.strokeStyle = `rgba(255,255,255,${0.1 + n.amp * 0.2})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    const step = 30;
    for (let x = G.l; x <= G.r + 0.1; x += (G.r - G.l) / 11) {
      for (let y = G.t; y <= G.b + 0.1; y += step) {
        const [wx, wy] = warp(x, y);
        if (y === G.t) ctx.moveTo(wx, wy);
        else ctx.lineTo(wx, wy);
      }
    }
    for (let y = G.t; y <= G.b + 0.1; y += step) {
      for (let x = G.l; x <= G.r + 0.1; x += (G.r - G.l) / 11) {
        const [wx, wy] = warp(x, y);
        if (x === G.l) ctx.moveTo(wx, wy);
        else ctx.lineTo(wx, wy);
      }
    }
    ctx.stroke();

    // Pfosten und Latte (nah an der Kamera, daher dick)
    const pw = 14;
    const post = (x) => {
      const g = ctx.createLinearGradient(x - pw / 2, 0, x + pw / 2, 0);
      g.addColorStop(0, '#c9d2df');
      g.addColorStop(0.4, '#ffffff');
      g.addColorStop(1, '#b7c1cf');
      ctx.fillStyle = g;
      ctx.fillRect(x - pw / 2, G.t - pw / 2, pw, G.b - G.t + pw / 2 + 4);
    };
    post(G.l);
    post(G.r);
    const g = ctx.createLinearGradient(0, G.t - pw / 2, 0, G.t + pw / 2);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(1, '#c3ccd9');
    ctx.fillStyle = g;
    ctx.fillRect(G.l - pw / 2, G.t - pw / 2, G.r - G.l + pw, pw);
    // Schnee auf der Latte
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(G.l - pw / 2 - 2, G.t - pw / 2 - 6, G.r - G.l + pw + 4, 8, 4);
    ctx.fill();
  }

  #lifePos(i) {
    const v = this.view;
    const top = v ? v.visTop + 72 / v.scale + 26 : 120;
    return { x: W - 30 - (C.leben - 1 - i) * 34, y: top };
  }

  #drawLives(ctx) {
    for (let i = 0; i < C.leben; i++) {
      const { x, y } = this.#lifePos(i);
      drawBauble(ctx, x, y, i < this.lives, this.colors[0], i);
    }
    // Serie
    if (this.streak >= C.serieAb) {
      const { y } = this.#lifePos(0);
      const pulse = 1 + Math.sin(this.anim * 8) * 0.06;
      ctx.save();
      ctx.translate(58, y);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = '#F2C14E';
      ctx.beginPath();
      ctx.roundRect(-46, -16, 92, 32, 16);
      ctx.fill();
      ctx.fillStyle = '#0B1D3A';
      ctx.font = '700 18px Fredoka, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`Serie ×${C.serieFaktor}`, 0, 1);
      ctx.restore();
    }
  }

  #drawFlash(ctx, view) {
    // roter Bildschirmrand bei Gegentor
    ctx.save();
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    const w = view.cssW, h = view.cssH, b = 34;
    ctx.globalAlpha = this.flash * 0.85;
    const edges = [
      [0, 0, w, b, 0, 0, 0, b],
      [0, h - b, w, b, 0, h, 0, h - b],
      [0, 0, b, h, 0, 0, b, 0],
      [w - b, 0, b, h, w, 0, w - b, 0],
    ];
    for (const [x, y, ew, eh, gx0, gy0, gx1, gy1] of edges) {
      const g = ctx.createLinearGradient(gx0, gy0, gx1, gy1);
      g.addColorStop(0, 'rgba(230,20,30,1)');
      g.addColorStop(1, 'rgba(230,20,30,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x, y, ew, eh);
    }
    ctx.restore();
  }

  #drawDebug(ctx) {
    ctx.save();
    ctx.strokeStyle = 'rgba(0,255,255,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(this.hand.x, this.hand.y, C.fangRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#0ff';
    ctx.beginPath();
    ctx.arc(this.hand.x, this.hand.y, 4, 0, Math.PI * 2);
    ctx.fill();
    for (const o of this.objects) {
      if (o.phase !== 'flug') continue;
      ctx.strokeStyle = '#ff0';
      ctx.beginPath();
      ctx.moveTo(o.tx - 6, o.ty); ctx.lineTo(o.tx + 6, o.ty);
      ctx.moveTo(o.tx, o.ty - 6); ctx.lineTo(o.tx, o.ty + 6);
      ctx.stroke();
    }
    const st = this.#stageCfg();
    ctx.fillStyle = '#ff0';
    ctx.font = '12px monospace';
    ctx.fillText(`t=${this.time.toFixed(1)} Stufe ${st.idx + 1} Flug ${st.flug.toFixed(2)}`, 8, 150);
    ctx.restore();
  }

  destroy() {}
}

// ---------------- Figuren und Objekte ----------------

function drawElf(ctx, x, y, kicking) {
  ctx.save();
  ctx.translate(x, y);
  // Beine
  ctx.strokeStyle = '#C8081B';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-3, -12); ctx.lineTo(-4, -1);
  ctx.moveTo(3, -12); ctx.lineTo(kicking ? 10 : 4, kicking ? -6 : -1);
  ctx.stroke();
  // Körper
  ctx.fillStyle = '#1f7a3a';
  ctx.beginPath();
  ctx.moveTo(-9, -12); ctx.lineTo(9, -12); ctx.lineTo(5, -27); ctx.lineTo(-5, -27);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#F2C14E';
  ctx.fillRect(-6, -18, 12, 2);
  // Kopf
  ctx.fillStyle = '#f3c9a6';
  ctx.beginPath();
  ctx.arc(0, -32, 6, 0, Math.PI * 2);
  ctx.fill();
  // Mütze
  ctx.fillStyle = '#1f7a3a';
  ctx.beginPath();
  ctx.moveTo(-6.5, -34); ctx.lineTo(6.5, -34); ctx.lineTo(10, -46);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#F2C14E';
  ctx.beginPath();
  ctx.arc(10, -46, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawMiniSnowman(ctx, x, y, kicking, t) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.sin(t * 4) * 0.06);
  ctx.fillStyle = '#F5F9FF';
  ctx.beginPath();
  ctx.arc(0, -9, 10, 0, Math.PI * 2);
  ctx.arc(0, -25, 7.5, 0, Math.PI * 2);
  ctx.arc(0, -37, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#C8081B';
  ctx.fillRect(-6, -32, 12, 3);
  ctx.fillStyle = '#1a1a1a';
  ctx.fillRect(-6, -43, 12, 2);
  ctx.fillRect(-4, -50, 8, 7);
  ctx.fillStyle = '#ff8a1f';
  ctx.beginPath();
  ctx.moveTo(0, -38); ctx.lineTo(6, -36.5); ctx.lineTo(0, -35);
  ctx.fill();
  if (kicking) {
    ctx.fillStyle = '#F5F9FF';
    ctx.beginPath();
    ctx.arc(10, -4, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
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

function drawBall(ctx, r, rot) {
  const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(1, '#cfd6e0');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.rotate(rot);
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
}

function drawSnowball(ctx, r, rot) {
  const g = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(1, '#c8d8ee');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(150,175,210,0.5)';
  for (let i = 0; i < 6; i++) {
    const a = rot + i * 1.9;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.5, r * 0.12, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawPresent(ctx, r) {
  const s = r * 1.6;
  ctx.fillStyle = '#C8081B';
  ctx.fillRect(-s / 2, -s / 2 + s * 0.12, s, s * 0.88);
  ctx.fillStyle = '#e0283a';
  ctx.fillRect(-s / 2 - s * 0.06, -s / 2, s * 1.12, s * 0.26);
  ctx.fillStyle = '#F2C14E';
  ctx.fillRect(-s * 0.09, -s / 2, s * 0.18, s);
  ctx.beginPath();
  ctx.ellipse(-s * 0.2, -s / 2 - s * 0.08, s * 0.2, s * 0.12, -0.5, 0, Math.PI * 2);
  ctx.ellipse(s * 0.2, -s / 2 - s * 0.08, s * 0.2, s * 0.12, 0.5, 0, Math.PI * 2);
  ctx.fill();
}

function drawGoldBall(ctx, r, rot, t) {
  const glow = ctx.createRadialGradient(0, 0, r * 0.6, 0, 0, r * 2);
  glow.addColorStop(0, 'rgba(255,220,100,0.55)');
  glow.addColorStop(1, 'rgba(255,220,100,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, r * 2, 0, Math.PI * 2);
  ctx.fill();
  const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
  g.addColorStop(0, '#fff6c8');
  g.addColorStop(0.5, '#F2C14E');
  g.addColorStop(1, '#b8860b');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.rotate(rot);
  ctx.fillStyle = 'rgba(140,95,0,0.55)';
  pentagon(ctx, 0, 0, r * 0.36);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
    pentagon(ctx, Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.95, r * 0.3, a);
  }
  ctx.restore();
  // Funkeln
  const tw = 0.6 + 0.4 * Math.sin(t * 14);
  ctx.strokeStyle = `rgba(255,255,255,${tw})`;
  ctx.lineWidth = Math.max(1, r * 0.08);
  ctx.beginPath();
  ctx.moveTo(r * 0.3, -r * 0.9); ctx.lineTo(r * 0.3, -r * 0.3);
  ctx.moveTo(0, -r * 0.6); ctx.lineTo(r * 0.6, -r * 0.6);
  ctx.stroke();
}

function drawCoal(ctx, r) {
  ctx.fillStyle = '#1c1c1c';
  ctx.beginPath();
  const pts = [[1, 0], [0.7, 0.65], [0.1, 0.95], [-0.6, 0.75], [-1, 0.1], [-0.75, -0.6], [-0.1, -0.95], [0.65, -0.75]];
  pts.forEach(([x, y], i) => {
    if (i === 0) ctx.moveTo(x * r, y * r);
    else ctx.lineTo(x * r, y * r);
  });
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#3a3a3a';
  ctx.beginPath();
  ctx.moveTo(-0.5 * r, -0.5 * r); ctx.lineTo(0.1 * r, -0.8 * r); ctx.lineTo(0.2 * r, -0.2 * r);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.beginPath();
  ctx.arc(-0.2 * r, -0.45 * r, r * 0.08, 0, Math.PI * 2);
  ctx.fill();
}

function drawBauble(ctx, x, y, alive, color, i) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.sin(performance.now() / 600 + i) * 0.08);
  if (alive) {
    ctx.strokeStyle = '#F2C14E';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -22); ctx.lineTo(0, -14);
    ctx.stroke();
    ctx.fillStyle = '#d9d9d9';
    ctx.fillRect(-4, -16, 8, 5);
    const g = ctx.createRadialGradient(-4, -4, 1, 0, 0, 13);
    g.addColorStop(0, '#ff8a8a');
    g.addColorStop(0.4, color);
    g.addColorStop(1, '#6d0410');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 9, Math.PI * 1.1, Math.PI * 1.45);
    ctx.stroke();
    ctx.strokeStyle = '#F2C14E';
    ctx.beginPath();
    ctx.moveTo(-12, 3); ctx.quadraticCurveTo(0, 7, 12, 3);
    ctx.stroke();
  } else {
    // zersprungene Kugel: nur noch Umriss
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, 13, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}
