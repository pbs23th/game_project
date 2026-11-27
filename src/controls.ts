import { playFeedback, prepareAudio } from './platforms/web/feedback';
import { submitPlayGamesScore } from './platforms/playGames';
import { reportResultRank } from './platforms/webLeaderboard';
import { controlBest, settings, type ControlGameId } from './storage/WebStorage';
import { numberLocale, t } from './i18n';

const W = 360;
const H = 480;

interface Palette {
  bg: string;
  grid: string;
  border: string;
  player: string;
  playerGlow: string;
  accent: string;
  danger: string;
  gold: string;
  line: string;
  text: string;
  muted: string;
  isLight: boolean;
}

function getPalette(): Palette {
  if (settings.theme === 'minimal') {
    return {
      bg: '#faf9f5',
      grid: 'rgba(24, 27, 32, 0.06)',
      border: '#dcd8cc',
      player: '#156d53',
      playerGlow: 'rgba(21, 109, 83, 0.24)',
      accent: '#396cb8',
      danger: '#d25342',
      gold: '#d99c26',
      line: '#181b20',
      text: '#181b20',
      muted: '#646972',
      isLight: true,
    };
  }
  if (settings.theme === 'tactile') {
    return {
      bg: '#1c2231',
      grid: 'rgba(255, 255, 255, 0.045)',
      border: '#3a4660',
      player: '#5be3a9',
      playerGlow: 'rgba(91, 227, 169, 0.34)',
      accent: '#4cc9f0',
      danger: '#ff6557',
      gold: '#ffd059',
      line: '#ff9666',
      text: '#f7f9fc',
      muted: '#9faec7',
      isLight: false,
    };
  }
  return {
    bg: '#0c131c',
    grid: 'rgba(91, 240, 196, 0.055)',
    border: 'rgba(91, 240, 196, 0.26)',
    player: '#5bf0c4',
    playerGlow: 'rgba(91, 240, 196, 0.42)',
    accent: '#6cb4ff',
    danger: '#ff5f73',
    gold: '#ffd85e',
    line: '#7cf7d2',
    text: '#eef6fc',
    muted: '#92a8bc',
    isLight: false,
  };
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

interface GameMeta {
  id: ControlGameId;
  eyebrow: string;
  title: string;
  subtitle: string;
  rules: readonly string[];
  unit: string;
  heroLabel: string;
  extraLabel: string;
  hudLabels: readonly [string, string, string];
  hint: string;
}

function getGameMeta(id: ControlGameId): GameMeta {
  if (id === 'echo') {
    return {
      id: 'echo',
      eyebrow: 'CONTROL · ECHO LOOP',
      title: t('ctrl.echo.title'),
      subtitle: t('ctrl.echo.subtitle'),
      rules: [t('ctrl.echo.r1'), t('ctrl.echo.r2'), t('ctrl.echo.r3')],
      unit: t('unit.rounds'),
      heroLabel: t('ctrl.echo.hero'),
      extraLabel: t('ctrl.echo.extra'),
      hudLabels: [t('ctrl.echo.h1'), t('ctrl.echo.h2'), t('ctrl.echo.h3')],
      hint: t('ctrl.echo.hint'),
    };
  }
  if (id === 'gravity') {
    return {
      id: 'gravity',
      eyebrow: 'CONTROL · GRAVITY BEND',
      title: t('ctrl.gravity.title'),
      subtitle: t('ctrl.gravity.subtitle'),
      rules: [t('ctrl.gravity.r1'), t('ctrl.gravity.r2'), t('ctrl.gravity.r3')],
      unit: t('unit.pts'),
      heroLabel: t('ctrl.gravity.hero'),
      extraLabel: t('ctrl.gravity.extra'),
      hudLabels: [t('ctrl.gravity.h1'), t('ctrl.gravity.h2'), t('ctrl.gravity.h3')],
      hint: t('ctrl.gravity.hint'),
    };
  }
  return {
    id: 'bounce',
    eyebrow: 'CONTROL · LINE BOUNCE',
    title: t('ctrl.bounce.title'),
    subtitle: t('ctrl.bounce.subtitle'),
    rules: [t('ctrl.bounce.r1'), t('ctrl.bounce.r2'), t('ctrl.bounce.r3')],
    unit: t('unit.pts'),
    heroLabel: t('ctrl.bounce.hero'),
    extraLabel: t('ctrl.bounce.extra'),
    hudLabels: [t('ctrl.bounce.h1'), t('ctrl.bounce.h2'), t('ctrl.bounce.h3')],
    hint: t('ctrl.bounce.hint'),
  };
}

interface GameResult {
  record: number;
  reason: string;
  extra: string;
}

interface ControlEngine {
  readonly hud: [string, string, string];
  readonly hint: string;
  onPointerDown(x: number, y: number): void;
  onPointerMove(x: number, y: number): void;
  onPointerUp(): void;
  update(dt: number): GameResult | null;
  render(ctx: CanvasRenderingContext2D, palette: Palette): void;
}

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

function dist(ax: number, ay: number, bx: number, by: number) {
  return Math.hypot(ax - bx, ay - by);
}

function drawArenaGrid(ctx: CanvasRenderingContext2D, palette: Palette) {
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = palette.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 36; x < W; x += 36) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
  }
  for (let y = 36; y < H; y += 36) {
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
  }
  ctx.stroke();
}

function spawnParticles(list: Particle[], x: number, y: number, color: string, count = 14, speed = 150) {
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.45;
    const mag = speed * (0.45 + Math.random() * 0.75);
    list.push({
      x,
      y,
      vx: Math.cos(angle) * mag,
      vy: Math.sin(angle) * mag,
      life: 0.48 + Math.random() * 0.24,
      maxLife: 0.72,
      color,
      size: 2.5 + Math.random() * 2.8,
    });
  }
}

function stepEffects(particles: Particle[], floats: FloatingText[], dt: number) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.94;
    p.vy *= 0.94;
    p.life -= dt;
    if (p.life <= 0) particles.splice(i, 1);
  }
  for (let i = floats.length - 1; i >= 0; i--) {
    const f = floats[i];
    f.y -= 28 * dt;
    f.life -= dt;
    if (f.life <= 0) floats.splice(i, 1);
  }
}

function renderEffects(ctx: CanvasRenderingContext2D, particles: Particle[], floats: FloatingText[]) {
  for (const p of particles) {
    ctx.save();
    ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  for (const f of floats) {
    ctx.save();
    ctx.globalAlpha = clamp(f.life / f.maxLife, 0, 1);
    ctx.fillStyle = f.color;
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(f.text, f.x, f.y);
    ctx.restore();
  }
}

/* =========================================================
   GAME 1: ECHO LOOP (과거의 나)
   ========================================================= */
interface EchoSample {
  t: number;
  x: number;
  y: number;
}

interface EchoClone {
  samples: EchoSample[];
  duration: number;
  x: number;
  y: number;
}

class EchoLoopGame implements ControlEngine {
  private px = W / 2;
  private py = H * 0.74;
  private readonly pr = 13;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;

  private round = 1;
  private roundLimit = 6.5;
  private roundTime = 0;
  private readonly graceSec = 0.85;
  private target = { x: W / 2, y: H * 0.24, r: 21 };
  private eraser: { x: number; y: number; r: number } | null = null;

  private recording: EchoSample[] = [];
  private echoes: EchoClone[] = [];
  private trail: { x: number; y: number }[] = [];
  private particles: Particle[] = [];
  private floats: FloatingText[] = [];
  private statusHint = t('ctrl.echo.hint');
  private pulse = 0;

  constructor() {
    this.recording.push({ t: 0, x: this.px, y: this.py });
  }

  get hud(): [string, string, string] {
    const left = Math.max(0, this.roundLimit - this.roundTime);
    return [`${this.round}`, `${left.toFixed(1)}${t('unit.sec')}`, `${this.echoes.length}${t('unit.clones')}`];
  }

  get hint() {
    return this.statusHint;
  }

  onPointerDown(x: number, y: number) {
    this.dragging = true;
    this.lastX = x;
    this.lastY = y;
    this.statusHint = '';
  }

  onPointerMove(x: number, y: number) {
    if (!this.dragging) return;
    const dx = (x - this.lastX) * 1.12;
    const dy = (y - this.lastY) * 1.12;
    this.lastX = x;
    this.lastY = y;
    this.px = clamp(this.px + dx, 22, W - 22);
    this.py = clamp(this.py + dy, 22, H - 22);
  }

  onPointerUp() {
    this.dragging = false;
  }

  private pickTarget() {
    let best = { x: W / 2, y: H / 2 };
    let bestScore = -1;
    for (let i = 0; i < 18; i++) {
      const cx = 44 + Math.random() * (W - 88);
      const cy = 48 + Math.random() * (H - 96);
      const dPlayer = dist(cx, cy, this.px, this.py);
      if (dPlayer < 145) continue;
      let minEchoStart = 200;
      for (const echo of this.echoes) {
        const s = echo.samples[0];
        minEchoStart = Math.min(minEchoStart, dist(cx, cy, s.x, s.y));
      }
      const score = dPlayer * 0.6 + minEchoStart;
      if (score > bestScore) {
        bestScore = score;
        best = { x: cx, y: cy };
      }
    }
    this.target = { x: best.x, y: best.y, r: 21 };
  }

  private spawnEraser() {
    for (let i = 0; i < 14; i++) {
      const cx = 44 + Math.random() * (W - 88);
      const cy = 54 + Math.random() * (H - 108);
      if (dist(cx, cy, this.px, this.py) > 95 && dist(cx, cy, this.target.x, this.target.y) > 95) {
        this.eraser = { x: cx, y: cy, r: 14 };
        return;
      }
    }
  }

  private sampleEcho(echo: EchoClone, t: number) {
    if (echo.samples.length === 1 || echo.duration <= 0.01) {
      return { x: echo.samples[0].x, y: echo.samples[0].y };
    }
    const cycle = echo.duration * 2;
    const mod = t % cycle;
    const localT = mod <= echo.duration ? mod : cycle - mod;
    const samples = echo.samples;
    let lo = 0;
    let hi = samples.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (samples[mid].t <= localT) lo = mid;
      else hi = mid;
    }
    const a = samples[lo];
    const b = samples[hi];
    const span = Math.max(0.0001, b.t - a.t);
    const ratio = clamp((localT - a.t) / span, 0, 1);
    return {
      x: a.x + (b.x - a.x) * ratio,
      y: a.y + (b.y - a.y) * ratio,
    };
  }

  update(dt: number): GameResult | null {
    this.pulse += dt * 4;
    this.roundTime += dt;
    stepEffects(this.particles, this.floats, dt);

    const lastSample = this.recording[this.recording.length - 1];
    if (!lastSample || this.roundTime - lastSample.t >= 0.025 || dist(this.px, this.py, lastSample.x, lastSample.y) > 4) {
      this.recording.push({ t: this.roundTime, x: this.px, y: this.py });
    }

    this.trail.push({ x: this.px, y: this.py });
    if (this.trail.length > 16) this.trail.shift();

    const lethal = this.roundTime >= this.graceSec;
    for (const echo of this.echoes) {
      const pos = this.sampleEcho(echo, this.roundTime);
      echo.x = pos.x;
      echo.y = pos.y;
      if (lethal && dist(this.px, this.py, echo.x, echo.y) < this.pr + 10) {
        playFeedback(false);
        return {
          record: this.round - 1,
          reason: t('ctrl.echo.hitReason', { round: this.round }),
          extra: `${this.echoes.length}${t('unit.clones')}`,
        };
      }
    }

    if (this.eraser && dist(this.px, this.py, this.eraser.x, this.eraser.y) < this.pr + this.eraser.r + 3) {
      playFeedback(true);
      const removed = this.echoes.shift();
      if (removed) {
        spawnParticles(this.particles, removed.x, removed.y, '#ffd85e', 16, 170);
      }
      spawnParticles(this.particles, this.eraser.x, this.eraser.y, '#ffd85e', 14, 150);
      this.floats.push({ x: this.eraser.x, y: this.eraser.y - 10, text: t('ctrl.echo.erasePop'), color: '#ffd85e', life: 0.9, maxLife: 0.9 });
      this.eraser = null;
    }

    if (dist(this.px, this.py, this.target.x, this.target.y) < this.pr + this.target.r) {
      playFeedback(true);
      spawnParticles(this.particles, this.target.x, this.target.y, getPalette().player, 18, 175);
      this.floats.push({ x: this.target.x, y: this.target.y - 14, text: `ROUND ${this.round} CLEAR`, color: getPalette().player, life: 0.85, maxLife: 0.85 });

      const finishedPath = this.recording.slice();
      finishedPath.push({ t: this.roundTime, x: this.px, y: this.py });
      this.echoes.push({
        samples: finishedPath,
        duration: Math.max(0.25, this.roundTime),
        x: finishedPath[0].x,
        y: finishedPath[0].y,
      });
      if (this.echoes.length > 16) this.echoes.shift();

      this.round++;
      this.roundTime = 0;
      this.roundLimit = Math.max(4.0, 6.5 - (this.round - 1) * 0.16);
      this.recording = [{ t: 0, x: this.px, y: this.py }];
      this.trail = [];
      this.pickTarget();
      this.eraser = null;
      if (this.round >= 4 && this.round % 3 === 1 && this.echoes.length >= 3) {
        this.spawnEraser();
      }
      return null;
    }

    if (this.roundTime >= this.roundLimit) {
      playFeedback(false);
      return {
        record: this.round - 1,
        reason: t('ctrl.echo.timeReason', { round: this.round }),
        extra: `${this.echoes.length}${t('unit.clones')}`,
      };
    }

    return null;
  }

  render(ctx: CanvasRenderingContext2D, palette: Palette) {
    drawArenaGrid(ctx, palette);

    // Draw target with circular timer arc
    const timeRatio = clamp(1 - this.roundTime / this.roundLimit, 0, 1);
    const pulseR = this.target.r + Math.sin(this.pulse) * 2.5;
    ctx.save();
    ctx.beginPath();
    ctx.arc(this.target.x, this.target.y, pulseR + 7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * timeRatio);
    ctx.strokeStyle = timeRatio < 0.28 ? palette.danger : palette.player;
    ctx.lineWidth = 3.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(this.target.x, this.target.y, this.target.r, 0, Math.PI * 2);
    ctx.fillStyle = palette.playerGlow;
    ctx.fill();
    ctx.strokeStyle = palette.player;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = palette.player;
    ctx.font = '800 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('GOAL', this.target.x, this.target.y);
    ctx.restore();

    // Draw golden eraser bonus
    if (this.eraser) {
      ctx.save();
      ctx.translate(this.eraser.x, this.eraser.y);
      ctx.rotate(this.pulse * 0.4);
      ctx.fillStyle = palette.gold;
      ctx.beginPath();
      ctx.moveTo(0, -13);
      ctx.lineTo(13, 0);
      ctx.lineTo(0, 13);
      ctx.lineTo(-13, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Draw echoes
    const graceRatio = clamp(this.roundTime / this.graceSec, 0, 1);
    for (let i = 0; i < this.echoes.length; i++) {
      const echo = this.echoes[i];
      ctx.save();
      // Faint path hint during grace period
      if (graceRatio < 1 && echo.samples.length > 1) {
        ctx.strokeStyle = palette.danger;
        ctx.globalAlpha = 0.22 * (1 - graceRatio * 0.5);
        ctx.setLineDash([4, 5]);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(echo.samples[0].x, echo.samples[0].y);
        for (let s = 2; s < echo.samples.length; s += 3) {
          ctx.lineTo(echo.samples[s].x, echo.samples[s].y);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.globalAlpha = graceRatio < 1 ? 0.32 + graceRatio * 0.45 : 0.92;
      ctx.beginPath();
      ctx.arc(echo.x, echo.y, 12, 0, Math.PI * 2);
      ctx.fillStyle = palette.danger;
      ctx.fill();
      ctx.strokeStyle = palette.isLight ? '#ffffff' : 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = '800 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), echo.x, echo.y);
      ctx.restore();
    }

    // Draw player trail
    for (let i = 0; i < this.trail.length; i++) {
      const pt = this.trail[i];
      const alpha = ((i + 1) / this.trail.length) * 0.35;
      ctx.fillStyle = palette.player;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, this.pr * (0.4 + 0.5 * (i / this.trail.length)), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Draw player orb
    ctx.save();
    ctx.shadowColor = palette.player;
    ctx.shadowBlur = palette.isLight ? 8 : 16;
    ctx.fillStyle = palette.player;
    ctx.beginPath();
    ctx.arc(this.px, this.py, this.pr, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(this.px - 3, this.py - 3, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    renderEffects(ctx, this.particles, this.floats);
  }
}

/* =========================================================
   GAME 2: GRAVITY BEND (중력 손가락)
   ========================================================= */
interface GravityOrb {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  kind: 'danger' | 'heavy' | 'gold';
  bent: boolean;
}

class GravityBendGame implements ControlEngine {
  private readonly cx = W / 2;
  private readonly cy = H / 2;
  private readonly coreR = 23;
  private hp = 3;
  private score = 0;
  private collisions = 0;
  private combo = 0;
  private comboTimer = 0;
  private elapsed = 0;
  private invuln = 0;
  private spawnTimer = 0.4;
  private goldTimer = 6.5;

  private pointerActive = false;
  private gx = W / 2;
  private gy = H / 2;
  private orbs: GravityOrb[] = [];
  private waves: { x: number; y: number; r: number; maxR: number; color: string }[] = [];
  private particles: Particle[] = [];
  private floats: FloatingText[] = [];
  private statusHint = t('ctrl.gravity.hint');

  get hud(): [string, string, string] {
    return [String(this.score), `${this.elapsed.toFixed(1)}${t('unit.sec')}`, '♥'.repeat(this.hp) + '♡'.repeat(3 - this.hp)];
  }

  get hint() {
    return this.statusHint;
  }

  onPointerDown(x: number, y: number) {
    this.pointerActive = true;
    this.gx = x;
    this.gy = y;
    this.statusHint = '';
  }

  onPointerMove(x: number, y: number) {
    if (!this.pointerActive) return;
    this.gx = x;
    this.gy = y;
  }

  onPointerUp() {
    this.pointerActive = false;
  }

  private spawnOrb(kind: GravityOrb['kind']) {
    const side = Math.floor(Math.random() * 4);
    let x = 0;
    let y = 0;
    if (side === 0) { x = Math.random() * W; y = -18; }
    else if (side === 1) { x = W + 18; y = Math.random() * H; }
    else if (side === 2) { x = Math.random() * W; y = H + 18; }
    else { x = -18; y = Math.random() * H; }

    const aimX = this.cx + (Math.random() - 0.5) * 34;
    const aimY = this.cy + (Math.random() - 0.5) * 34;
    if (kind === 'gold') {
      const offsetAngle = Math.atan2(this.cy - y, this.cx - x) + (Math.random() < 0.5 ? 0.34 : -0.34);
      const speed = 58;
      this.orbs.push({
        x, y,
        vx: Math.cos(offsetAngle) * speed,
        vy: Math.sin(offsetAngle) * speed,
        r: 12,
        kind: 'gold',
        bent: false,
      });
      return;
    }

    const angle = Math.atan2(aimY - y, aimX - x);
    const speedRamp = Math.min(38, this.elapsed * 0.42);
    const baseSpeed = kind === 'heavy' ? 48 + speedRamp * 0.6 : 54 + speedRamp + Math.random() * 12;
    this.orbs.push({
      x,
      y,
      vx: Math.cos(angle) * baseSpeed,
      vy: Math.sin(angle) * baseSpeed,
      r: kind === 'heavy' ? 15 : 11,
      kind,
      bent: false,
    });
  }

  update(dt: number): GameResult | null {
    this.elapsed += dt;
    if (this.invuln > 0) this.invuln = Math.max(0, this.invuln - dt);
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    stepEffects(this.particles, this.floats, dt);
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.r += 200 * dt;
      if (w.r >= w.maxR) this.waves.splice(i, 1);
    }

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      const heavyChance = this.elapsed > 30 ? 0.2 : 0;
      this.spawnOrb(Math.random() < heavyChance ? 'heavy' : 'danger');
      if (this.elapsed > 45 && Math.random() < 0.25) {
        this.spawnOrb('danger');
      }
      this.spawnTimer = Math.max(0.76, 1.65 - this.elapsed * 0.011);
    }

    this.goldTimer -= dt;
    if (this.goldTimer <= 0) {
      this.spawnOrb('gold');
      this.goldTimer = 7.5 + Math.random() * 3.5;
    }

    // Apply responsive magnetic gravity well to orbs
    const wellRange = 250;
    for (const orb of this.orbs) {
      if (this.pointerActive) {
        const dx = this.gx - orb.x;
        const dy = this.gy - orb.y;
        const d = Math.hypot(dx, dy);
        if (d < wellRange && d > 1) {
          const proximity = 1 - d / wellRange;
          const mass = orb.kind === 'heavy' ? 0.78 : orb.kind === 'gold' ? 1.15 : 1;
          // Dampen old inward momentum so orbs visibly curve & follow your finger
          const damp = Math.pow(0.24, dt * proximity);
          orb.vx *= damp;
          orb.vy *= damp;
          // Strong, smooth attraction toward finger (easing near center to avoid jitter)
          const centerEase = clamp(d / 26, 0.25, 1);
          const accel = (260 + 540 * proximity * proximity) * mass * centerEase;
          orb.vx += (dx / d) * accel * dt;
          orb.vy += (dy / d) * accel * dt;
          orb.bent = true;
        }
      }
      const speed = Math.hypot(orb.vx, orb.vy);
      if (speed > 260) {
        orb.vx = (orb.vx / speed) * 260;
        orb.vy = (orb.vy / speed) * 260;
      }
      orb.x += orb.vx * dt;
      orb.y += orb.vy * dt;
    }

    // Danger orb-to-orb collisions -> BOOM + chain blast!
    const dead = new Set<number>();
    const palette = getPalette();
    for (let i = 0; i < this.orbs.length; i++) {
      if (dead.has(i) || this.orbs[i].kind === 'gold') continue;
      for (let j = i + 1; j < this.orbs.length; j++) {
        if (dead.has(j) || this.orbs[j].kind === 'gold') continue;
        const a = this.orbs[i];
        const b = this.orbs[j];
        if (dist(a.x, a.y, b.x, b.y) < a.r + b.r + 7) {
          dead.add(i);
          dead.add(j);
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          const blastR = a.kind === 'heavy' || b.kind === 'heavy' ? 96 : 64;
          let hitCount = 2;
          for (let k = 0; k < this.orbs.length; k++) {
            if (dead.has(k) || this.orbs[k].kind === 'gold') continue;
            if (dist(mx, my, this.orbs[k].x, this.orbs[k].y) < blastR) {
              dead.add(k);
              hitCount++;
            }
          }
          this.collisions++;
          this.combo++;
          this.comboTimer = 4.8;
          const pts = 150 * (hitCount - 1) * Math.min(this.combo, 6);
          this.score += pts;
          playFeedback(true);
          spawnParticles(this.particles, mx, my, palette.accent, 22, 195);
          this.waves.push({ x: mx, y: my, r: 10, maxR: blastR + 12, color: palette.accent });
          this.floats.push({
            x: mx,
            y: my - 10,
            text: hitCount > 2 ? t('ctrl.gravity.chain', { pts, n: hitCount }) : this.combo > 1 ? t('ctrl.gravity.combo', { pts, n: this.combo }) : `+${pts}`,
            color: palette.accent,
            life: 0.95,
            maxLife: 0.95,
          });
        }
      }
    }

    // Core hits and offscreen cleanup
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      if (dead.has(i)) {
        this.orbs.splice(i, 1);
        continue;
      }
      const orb = this.orbs[i];
      if (dist(orb.x, orb.y, this.cx, this.cy) < this.coreR + orb.r - 2) {
        if (orb.kind === 'gold') {
          this.score += 300;
          const healed = this.hp < 3;
          if (healed) this.hp++;
          playFeedback(true);
          spawnParticles(this.particles, this.cx, this.cy, palette.gold, 18, 175);
          this.waves.push({ x: this.cx, y: this.cy, r: this.coreR, maxR: 72, color: palette.gold });
          this.floats.push({ x: this.cx, y: this.cy - 28, text: healed ? t('ctrl.gravity.heal') : '+300', color: palette.gold, life: 1, maxLife: 1 });
        } else if (this.invuln <= 0) {
          this.hp--;
          this.combo = 0;
          this.invuln = 0.6;
          playFeedback(false);
          spawnParticles(this.particles, orb.x, orb.y, palette.danger, 18, 180);
          this.waves.push({ x: this.cx, y: this.cy, r: this.coreR, maxR: 84, color: palette.danger });
        }
        this.orbs.splice(i, 1);
        if (this.hp <= 0) {
          return {
            record: this.score,
            reason: t('ctrl.gravity.endReason', { sec: this.elapsed.toFixed(1) }),
            extra: t('ctrl.gravity.extraVal', { n: this.collisions }),
          };
        }
        continue;
      }

      if (orb.x < -55 || orb.x > W + 55 || orb.y < -55 || orb.y > H + 55) {
        if (orb.kind !== 'gold' && orb.bent) this.score += 20;
        this.orbs.splice(i, 1);
      }
    }

    return null;
  }

  render(ctx: CanvasRenderingContext2D, palette: Palette) {
    drawArenaGrid(ctx, palette);

    // Shockwaves
    for (const w of this.waves) {
      ctx.save();
      ctx.globalAlpha = clamp(1 - w.r / w.maxR, 0, 1) * 0.7;
      ctx.strokeStyle = w.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Gravity well visual
    if (this.pointerActive) {
      const spin = this.elapsed * 4.5;
      ctx.save();
      const grad = ctx.createRadialGradient(this.gx, this.gy, 4, this.gx, this.gy, 115);
      grad.addColorStop(0, palette.playerGlow);
      grad.addColorStop(1, 'transparent');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(this.gx, this.gy, 115, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.65;
      ctx.beginPath();
      ctx.arc(this.gx, this.gy, 22 + Math.sin(spin) * 4, spin, spin + Math.PI * 1.4);
      ctx.stroke();
      ctx.globalAlpha = 0.35;
      ctx.beginPath();
      ctx.arc(this.gx, this.gy, 46, -spin * 0.8, -spin * 0.8 + Math.PI * 1.2);
      ctx.stroke();

      // Tether lines to pulled orbs
      ctx.lineWidth = 2;
      for (const orb of this.orbs) {
        const d = dist(this.gx, this.gy, orb.x, orb.y);
        if (d < 250) {
          ctx.globalAlpha = clamp((1 - d / 250) * 0.65, 0.14, 0.65);
          ctx.beginPath();
          ctx.moveTo(this.gx, this.gy);
          ctx.lineTo(orb.x, orb.y);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Central core
    ctx.save();
    ctx.beginPath();
    ctx.arc(this.cx, this.cy, this.coreR + 10, 0, Math.PI * 2);
    ctx.strokeStyle = this.invuln > 0 ? palette.danger : palette.playerGlow;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.shadowColor = this.invuln > 0 ? palette.danger : palette.player;
    ctx.shadowBlur = palette.isLight ? 8 : 20;
    ctx.fillStyle = this.invuln > 0 ? palette.danger : palette.player;
    ctx.beginPath();
    ctx.arc(this.cx, this.cy, this.coreR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = palette.isLight ? '#ffffff' : palette.bg;
    ctx.font = '900 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(this.hp), this.cx, this.cy);
    ctx.restore();

    // Orbs
    for (const orb of this.orbs) {
      ctx.save();
      const fill = orb.kind === 'gold' ? palette.gold : palette.danger;
      ctx.fillStyle = fill;
      ctx.shadowColor = fill;
      ctx.shadowBlur = palette.isLight ? 4 : 12;
      ctx.beginPath();
      ctx.arc(orb.x, orb.y, orb.r, 0, Math.PI * 2);
      ctx.fill();
      if (orb.kind === 'heavy') {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      if (orb.kind === 'gold') {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(orb.x - 2.5, orb.y - 2.5, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    renderEffects(ctx, this.particles, this.floats);
  }
}

/* =========================================================
   GAME 3: LINE BOUNCE (즉석 트램펄린)
   ========================================================= */
interface BounceLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  life: number;
  maxLife: number;
  vibrate: number;
  cooldown: number;
}

interface BounceTarget {
  x: number;
  y: number;
  r: number;
  pulse: number;
}

interface HazardBumper {
  x: number;
  y: number;
  vx: number;
  r: number;
}

class LineBounceGame implements ControlEngine {
  private bx = W / 2;
  private by = H * 0.28;
  private vx = 95;
  private vy = 165;
  private readonly br = 11;

  private shields = 3;
  private score = 0;
  private smashed = 0;
  private combo = 0;
  private invuln = 0;

  private drawing = false;
  private draft: { x1: number; y1: number; x2: number; y2: number } | null = null;
  private lines: BounceLine[] = [];
  private targets: BounceTarget[] = [];
  private bumpers: HazardBumper[] = [];
  private trail: { x: number; y: number }[] = [];
  private particles: Particle[] = [];
  private floats: FloatingText[] = [];
  private statusHint = t('ctrl.bounce.hint');

  constructor() {
    this.spawnTarget();
    this.spawnTarget();
  }

  get hud(): [string, string, string] {
    return [String(this.score), `${this.smashed}${t('unit.count')}`, '◆'.repeat(this.shields) + '◇'.repeat(3 - this.shields)];
  }

  get hint() {
    return this.statusHint;
  }

  onPointerDown(x: number, y: number) {
    this.drawing = true;
    this.draft = { x1: x, y1: y, x2: x, y2: y };
    this.statusHint = '';
  }

  onPointerMove(x: number, y: number) {
    if (!this.drawing || !this.draft) return;
    this.draft.x2 = x;
    this.draft.y2 = y;
  }

  onPointerUp() {
    if (this.drawing && this.draft) {
      const len = dist(this.draft.x1, this.draft.y1, this.draft.x2, this.draft.y2);
      if (len >= 18) {
        this.lines.push({
          ...this.draft,
          life: 3.1,
          maxLife: 3.1,
          vibrate: 0,
          cooldown: 0,
        });
        if (this.lines.length > 3) this.lines.shift();
      }
    }
    this.drawing = false;
    this.draft = null;
  }

  private spawnTarget() {
    for (let i = 0; i < 16; i++) {
      const cx = 44 + Math.random() * (W - 88);
      const cy = 54 + Math.random() * (H * 0.56);
      const clearBall = dist(cx, cy, this.bx, this.by) > 90;
      const clearOthers = this.targets.every(t => dist(cx, cy, t.x, t.y) > 74);
      if (clearBall && clearOthers) {
        this.targets.push({ x: cx, y: cy, r: 19, pulse: Math.random() * 6 });
        return;
      }
    }
    this.targets.push({ x: W / 2, y: 90, r: 19, pulse: 0 });
  }

  private bounceOnSegment(x1: number, y1: number, x2: number, y2: number): boolean {
    const segDx = x2 - x1;
    const segDy = y2 - y1;
    const lenSq = segDx * segDx + segDy * segDy;
    if (lenSq < 324) return false;
    const t = clamp(((this.bx - x1) * segDx + (this.by - y1) * segDy) / lenSq, 0, 1);
    const closestX = x1 + t * segDx;
    const closestY = y1 + t * segDy;
    const dx = this.bx - closestX;
    const dy = this.by - closestY;
    const d = Math.hypot(dx, dy);
    if (d > this.br + 4) return false;

    const nx = d > 0.001 ? dx / d : -segDy / Math.sqrt(lenSq);
    const ny = d > 0.001 ? dy / d : segDx / Math.sqrt(lenSq);
    const dot = this.vx * nx + this.vy * ny;
    if (dot >= 0) return false;

    this.vx -= 2 * dot * nx;
    this.vy -= 2 * dot * ny;
    const speed = clamp(Math.hypot(this.vx, this.vy) * 1.035, 215, 360);
    const cur = Math.hypot(this.vx, this.vy) || 1;
    this.vx = (this.vx / cur) * speed;
    this.vy = (this.vy / cur) * speed;

    // Push ball outside the line cleanly
    const push = this.br + 5 - d;
    this.bx += nx * push;
    this.by += ny * push;
    return true;
  }

  update(dt: number): GameResult | null {
    if (this.invuln > 0) this.invuln = Math.max(0, this.invuln - dt);
    stepEffects(this.particles, this.floats, dt);
    const palette = getPalette();

    // Update lines
    for (let i = this.lines.length - 1; i >= 0; i--) {
      const line = this.lines[i];
      line.life -= dt;
      if (line.vibrate > 0) line.vibrate = Math.max(0, line.vibrate - dt * 5);
      if (line.cooldown > 0) line.cooldown = Math.max(0, line.cooldown - dt);
      if (line.life <= 0) this.lines.splice(i, 1);
    }

    // Update moving hazard bumpers
    for (const b of this.bumpers) {
      b.x += b.vx * dt;
      if (b.x < 36 || b.x > W - 36) b.vx *= -1;
    }

    // Substep ball physics for crisp zero-tunneling reflections
    const steps = 2;
    const subDt = dt / steps;
    for (let s = 0; s < steps; s++) {
      this.vy += 125 * subDt; // Gentle gravity arc!
      this.bx += this.vx * subDt;
      this.by += this.vy * subDt;

      // Side & top walls
      if (this.bx < this.br + 4) { this.bx = this.br + 4; this.vx = Math.abs(this.vx); }
      if (this.bx > W - this.br - 4) { this.bx = W - this.br - 4; this.vx = -Math.abs(this.vx); }
      if (this.by < this.br + 4) { this.by = this.br + 4; this.vy = Math.abs(this.vy); }

      // Drawn lines + active draft line
      for (const line of this.lines) {
        if (line.cooldown <= 0 && this.bounceOnSegment(line.x1, line.y1, line.x2, line.y2)) {
          line.vibrate = 1;
          line.cooldown = 0.1;
          playFeedback(true);
          spawnParticles(this.particles, this.bx, this.by, palette.line, 8, 120);
        }
      }
      if (this.draft && this.bounceOnSegment(this.draft.x1, this.draft.y1, this.draft.x2, this.draft.y2)) {
        playFeedback(true);
        spawnParticles(this.particles, this.bx, this.by, palette.line, 8, 120);
      }
    }

    this.trail.push({ x: this.bx, y: this.by });
    if (this.trail.length > 14) this.trail.shift();

    // Target collisions
    for (let i = this.targets.length - 1; i >= 0; i--) {
      const target = this.targets[i];
      target.pulse += dt * 4;
      if (dist(this.bx, this.by, target.x, target.y) < this.br + target.r) {
        this.smashed++;
        this.combo++;
        const pts = 100 * Math.min(this.combo, 5);
        this.score += pts;
        playFeedback(true);
        spawnParticles(this.particles, target.x, target.y, palette.gold, 16, 175);
        this.floats.push({
          x: target.x,
          y: target.y - 12,
          text: this.combo > 1 ? `+${pts} ×${this.combo}` : `+${pts}`,
          color: palette.gold,
          life: 0.85,
          maxLife: 0.85,
        });
        this.targets.splice(i, 1);
        this.spawnTarget();

        if (this.smashed === 5 && this.bumpers.length < 1) {
          this.bumpers.push({ x: W * 0.3, y: H * 0.56, vx: 68, r: 15 });
        } else if (this.smashed === 12 && this.bumpers.length < 2) {
          this.bumpers.push({ x: W * 0.7, y: H * 0.38, vx: -78, r: 15 });
        }
      }
    }

    // Bottom hazard & bumper hits
    let hitHazard = false;
    if (this.by >= H - 14 - this.br) {
      this.by = H - 15 - this.br;
      this.vy = -Math.max(245, Math.abs(this.vy));
      hitHazard = true;
    } else {
      for (const b of this.bumpers) {
        const d = dist(this.bx, this.by, b.x, b.y);
        if (d < this.br + b.r) {
          const nx = (this.bx - b.x) / (d || 1);
          const ny = (this.by - b.y) / (d || 1);
          this.vx = nx * 240;
          this.vy = ny * 240;
          hitHazard = true;
          break;
        }
      }
    }

    if (hitHazard && this.invuln <= 0) {
      this.shields--;
      this.combo = 0;
      this.invuln = 0.85;
      playFeedback(false);
      spawnParticles(this.particles, this.bx, this.by, palette.danger, 16, 170);
      if (this.shields <= 0) {
        return {
          record: this.score,
          reason: t('ctrl.bounce.endReason', { n: this.smashed }),
          extra: `${this.smashed}${t('unit.count')}`,
        };
      }
    }

    return null;
  }

  render(ctx: CanvasRenderingContext2D, palette: Palette) {
    drawArenaGrid(ctx, palette);

    // Bottom red hazard zone
    ctx.save();
    const dangerGrad = ctx.createLinearGradient(0, H - 26, 0, H);
    dangerGrad.addColorStop(0, 'transparent');
    dangerGrad.addColorStop(1, palette.danger);
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = dangerGrad;
    ctx.fillRect(0, H - 26, W, 26);
    ctx.globalAlpha = 1;
    ctx.fillStyle = palette.danger;
    ctx.fillRect(0, H - 10, W, 10);
    ctx.restore();

    // Targets
    for (const target of this.targets) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(target.x, target.y, target.r + Math.sin(target.pulse) * 2, 0, Math.PI * 2);
      ctx.fillStyle = palette.isLight ? 'rgba(217, 156, 38, 0.16)' : 'rgba(255, 216, 94, 0.16)';
      ctx.fill();
      ctx.strokeStyle = palette.gold;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(target.x, target.y, 6, 0, Math.PI * 2);
      ctx.fillStyle = palette.gold;
      ctx.fill();
      ctx.restore();
    }

    // Hazard bumpers
    for (const b of this.bumpers) {
      ctx.save();
      ctx.fillStyle = palette.danger;
      ctx.shadowColor = palette.danger;
      ctx.shadowBlur = palette.isLight ? 4 : 12;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(b.x - 5, b.y - 5);
      ctx.lineTo(b.x + 5, b.y + 5);
      ctx.moveTo(b.x + 5, b.y - 5);
      ctx.lineTo(b.x - 5, b.y + 5);
      ctx.stroke();
      ctx.restore();
    }

    // Drawn trampoline lines
    const drawLine = (x1: number, y1: number, x2: number, y2: number, alpha: number, vibrate: number) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = palette.line;
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.shadowColor = palette.line;
      ctx.shadowBlur = palette.isLight ? 0 : 12;
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      const angle = Math.atan2(y2 - y1, x2 - x1) + Math.PI / 2;
      const bend = Math.sin(vibrate * Math.PI * 4) * vibrate * 10;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo(mx + Math.cos(angle) * bend, my + Math.sin(angle) * bend, x2, y2);
      ctx.stroke();

      ctx.fillStyle = palette.line;
      ctx.beginPath();
      ctx.arc(x1, y1, 4, 0, Math.PI * 2);
      ctx.arc(x2, y2, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    for (const line of this.lines) {
      drawLine(line.x1, line.y1, line.x2, line.y2, clamp(line.life / 0.8, 0.22, 1), line.vibrate);
    }
    if (this.draft && dist(this.draft.x1, this.draft.y1, this.draft.x2, this.draft.y2) > 8) {
      drawLine(this.draft.x1, this.draft.y1, this.draft.x2, this.draft.y2, 0.72, 0);
    }

    // Ball trail
    for (let i = 0; i < this.trail.length; i++) {
      const pt = this.trail[i];
      ctx.fillStyle = this.invuln > 0 ? palette.danger : palette.player;
      ctx.globalAlpha = ((i + 1) / this.trail.length) * 0.34;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, this.br * (0.35 + 0.55 * (i / this.trail.length)), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Energy ball
    ctx.save();
    const ballColor = this.invuln > 0 ? palette.danger : palette.player;
    ctx.shadowColor = ballColor;
    ctx.shadowBlur = palette.isLight ? 6 : 16;
    ctx.fillStyle = ballColor;
    ctx.beginPath();
    ctx.arc(this.bx, this.by, this.br, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(this.bx - 3, this.by - 3, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    renderEffects(ctx, this.particles, this.floats);
  }
}

/* =========================================================
   SHARED CONTROLLER
   ========================================================= */
function createEngine(id: ControlGameId): ControlEngine {
  if (id === 'echo') return new EchoLoopGame();
  if (id === 'gravity') return new GravityBendGame();
  return new LineBounceGame();
}

export function setupControls(
  menu: HTMLElement,
  openMenu: () => void,
  setPlaying: (playing: boolean) => void,
) {
  const get = (id: string) => document.getElementById(id)!;
  const intro = get('control-intro');
  const play = get('control-play');
  const results = get('control-results');
  const canvas = get('control-canvas') as HTMLCanvasElement;
  const ctx = canvas.getContext('2d')!;
  const hint = get('control-hint');

  let activeId: ControlGameId = 'echo';
  let engine: ControlEngine | null = null;
  let frameId = 0;
  let lastFrameAt = 0;
  let activePointerId: number | null = null;

  function formatRecord(id: ControlGameId, value: number) {
    const unit = getGameMeta(id).unit;
    return id === 'echo' ? `${value}${unit}` : `${value.toLocaleString(numberLocale())}${unit}`;
  }

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(rect.width * dpr));
    const height = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
  }

  function toLogical(event: PointerEvent) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: clamp(((event.clientX - rect.left) / Math.max(1, rect.width)) * W, 0, W),
      y: clamp(((event.clientY - rect.top) / Math.max(1, rect.height)) * H, 0, H),
    };
  }

  function show(screen: HTMLElement) {
    menu.hidden = true;
    [intro, play, results].forEach(el => { el.hidden = el !== screen; });
    setPlaying(screen === play);
  }

  function openIntro(id: ControlGameId) {
    activeId = id;
    const meta = getGameMeta(id);
    get('control-eyebrow').textContent = meta.eyebrow;
    get('control-title').textContent = meta.title;
    get('control-subtitle').textContent = meta.subtitle;
    get('control-rules').replaceChildren(
      ...meta.rules.map(rule => {
        const li = document.createElement('li');
        li.textContent = rule;
        return li;
      }),
    );
    get('control-intro-best').textContent = formatRecord(id, controlBest(id));
    show(intro);
    get('control-start').focus();
  }

  function stopLoop() {
    cancelAnimationFrame(frameId);
    frameId = 0;
    engine = null;
    activePointerId = null;
  }

  function finish(result: GameResult) {
    const meta = getGameMeta(activeId);
    const best = controlBest(activeId, result.record);
    if (result.record > 0) {
      void submitPlayGamesScore(activeId, result.record);
    }
    reportResultRank('control-rank', activeId, result.record);
    stopLoop();
    get('control-result-eyebrow').textContent = meta.eyebrow;
    get('control-result-title').textContent = meta.title;
    get('control-result-reason').textContent = result.reason;
    get('control-hero-label').textContent = meta.heroLabel;
    get('control-hero-value').textContent = formatRecord(activeId, result.record);
    get('control-final-best').textContent = formatRecord(activeId, best);
    get('control-extra-label').textContent = meta.extraLabel;
    get('control-extra-value').textContent = result.extra;
    show(results);
    get('control-retry').focus();
  }

  function tick(now: number) {
    if (!engine) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameAt) / 1000));
    lastFrameAt = now;

    const outcome = engine.update(dt);
    const [s1, s2, s3] = engine.hud;
    get('control-stat1-value').textContent = s1;
    get('control-stat2-value').textContent = s2;
    get('control-stat3-value').textContent = s3;
    hint.textContent = engine.hint;

    resizeCanvas();
    ctx.save();
    ctx.scale(canvas.width / W, canvas.height / H);
    engine.render(ctx, getPalette());
    ctx.restore();

    if (outcome) {
      finish(outcome);
      return;
    }
    frameId = requestAnimationFrame(tick);
  }

  function start() {
    prepareAudio();
    const meta = getGameMeta(activeId);
    get('control-stat1-label').textContent = meta.hudLabels[0];
    get('control-stat2-label').textContent = meta.hudLabels[1];
    get('control-stat3-label').textContent = meta.hudLabels[2];
    engine = createEngine(activeId);
    hint.textContent = meta.hint;
    show(play);
    resizeCanvas();
    lastFrameAt = performance.now();
    frameId = requestAnimationFrame(tick);
  }

  function leave() {
    stopLoop();
    [intro, play, results].forEach(el => { el.hidden = true; });
    openMenu();
    get(`select-${activeId}`).focus();
  }

  canvas.addEventListener('pointerdown', event => {
    if (!engine || !event.isPrimary) return;
    activePointerId = event.pointerId;
    canvas.setPointerCapture(event.pointerId);
    const pt = toLogical(event);
    engine.onPointerDown(pt.x, pt.y);
  });

  canvas.addEventListener('pointermove', event => {
    if (!engine || event.pointerId !== activePointerId) return;
    const pt = toLogical(event);
    engine.onPointerMove(pt.x, pt.y);
  });

  const endPointer = (event: PointerEvent) => {
    if (!engine || event.pointerId !== activePointerId) return;
    activePointerId = null;
    engine.onPointerUp();
  };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && engine) lastFrameAt = performance.now();
  });

  for (const id of ['echo', 'gravity', 'bounce'] as const) {
    get(`select-${id}`).addEventListener('click', () => openIntro(id));
  }
  get('control-start').addEventListener('click', start);
  get('control-retry').addEventListener('click', start);
  get('control-home').addEventListener('click', leave);
  get('control-results-home').addEventListener('click', leave);

  return {
    get opened() {
      return !intro.hidden || !play.hidden || !results.hidden;
    },
    leave,
  };
}
