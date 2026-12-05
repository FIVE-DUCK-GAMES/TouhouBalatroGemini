import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { SUIT_META } from '../game/data';
import type { Suit } from '../game/types';

export interface DanmakuVfxHandle {
  fireProjectile: (opts: {
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    suit: Suit;
    power?: number;
  }) => void;
  grazeSpark: (x: number, y: number, targetX?: number, targetY?: number) => void;
  hitBurst: (x: number, y: number) => void;
  bombShockwave: (accent?: string) => void;
  spellBreakShower: (originX: number, originY: number, vacuumX: number, vacuumY: number) => void;
}

interface Projectile {
  x: number;
  y: number;
  sx: number;
  sy: number;
  cx: number;
  cy: number;
  tx: number;
  ty: number;
  t: number;
  speed: number;
  color: string;
  size: number;
  suit: Suit;
  trail: Array<{ x: number; y: number }>;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  shape: 'circle' | 'star' | 'shard';
  rot: number;
  vr: number;
}

interface RingWave {
  x: number;
  y: number;
  r: number;
  maxR: number;
  life: number;
  maxLife: number;
  color: string;
  lineWidth: number;
  ornate?: boolean;
}

interface PickupItem {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  vacuumDelay: number;
  tx: number;
  ty: number;
  kind: 'P' | 'POINT';
  done: boolean;
}

interface ElectricArc {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  life: number;
  maxLife: number;
}

export const DanmakuVfx = forwardRef<DanmakuVfxHandle>((_, ref) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const projectilesRef = useRef<Projectile[]>([]);
  const particlesRef = useRef<Particle[]>([]);
  const ringsRef = useRef<RingWave[]>([]);
  const pickupsRef = useRef<PickupItem[]>([]);
  const arcsRef = useRef<ElectricArc[]>([]);

  const spawnBurst = (x: number, y: number, color: string, count: number, speed = 190) => {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const spd = speed * (0.45 + Math.random() * 0.75);
      particlesRef.current.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0,
        maxLife: 0.32 + Math.random() * 0.28,
        size: 3 + Math.random() * 4.5,
        color,
        shape: i % 3 === 0 ? 'star' : 'circle',
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 10,
      });
    }
  };

  useImperativeHandle(ref, () => ({
    fireProjectile({ fromX, fromY, toX, toY, suit, power = 1 }) {
      const color = SUIT_META[suit].bulletColor;
      const count = Math.min(6, Math.max(1, power + 1));
      for (let i = 0; i < count; i++) {
        const spread = (i - (count - 1) / 2) * 85 + (Math.random() - 0.5) * 45;
        const midX = (fromX + toX) * 0.5 + spread;
        const midY = (fromY + toY) * 0.5 - 35 + (Math.random() - 0.5) * 40;
        projectilesRef.current.push({
          x: fromX,
          y: fromY,
          sx: fromX,
          sy: fromY,
          cx: midX,
          cy: midY,
          tx: toX + (Math.random() - 0.5) * 32,
          ty: toY + (Math.random() - 0.5) * 24,
          t: -i * 0.06,
          speed: 3.1 + Math.random() * 0.65,
          color,
          size: 6 + power * 1.4,
          suit,
          trail: [],
        });
      }
      spawnBurst(fromX, fromY, color, 5, 110);
    },

    grazeSpark(x, y, targetX, targetY) {
      spawnBurst(x, y, '#67e8f9', 10, 175);
      spawnBurst(x, y, '#fde047', 6, 120);
      ringsRef.current.push({
        x,
        y,
        r: 8,
        maxR: 48,
        life: 0,
        maxLife: 0.28,
        color: '#67e8f9',
        lineWidth: 3,
      });
      if (targetX !== undefined && targetY !== undefined) {
        arcsRef.current.push({
          x1: x,
          y1: y,
          x2: targetX,
          y2: targetY,
          life: 0,
          maxLife: 0.22,
        });
      }
    },

    hitBurst(x, y) {
      spawnBurst(x, y, '#ff2d55', 22, 260);
      spawnBurst(x, y, '#ffffff', 8, 160);
      ringsRef.current.push({
        x,
        y,
        r: 10,
        maxR: 110,
        life: 0,
        maxLife: 0.42,
        color: '#ff2d55',
        lineWidth: 6,
      });
    },

    bombShockwave(accent = '#fb7185') {
      const cx = window.innerWidth * 0.5;
      const cy = window.innerHeight * 0.48;
      const maxR = Math.hypot(window.innerWidth, window.innerHeight) * 0.65;
      ringsRef.current.push({
        x: cx,
        y: cy,
        r: 20,
        maxR,
        life: 0,
        maxLife: 0.78,
        color: accent,
        lineWidth: 10,
        ornate: true,
      });
      ringsRef.current.push({
        x: cx,
        y: cy,
        r: 10,
        maxR: maxR * 0.82,
        life: -0.08,
        maxLife: 0.72,
        color: '#fef08a',
        lineWidth: 5,
      });
      spawnBurst(cx, cy, accent, 32, 420);
      spawnBurst(cx, cy, '#fef08a', 24, 320);
      spawnBurst(cx, cy, '#ffffff', 16, 240);
    },

    spellBreakShower(originX, originY, vacuumX, vacuumY) {
      ringsRef.current.push({
        x: originX,
        y: originY,
        r: 16,
        maxR: Math.max(window.innerWidth, window.innerHeight) * 0.48,
        life: 0,
        maxLife: 0.65,
        color: '#facc15',
        lineWidth: 7,
        ornate: true,
      });
      spawnBurst(originX, originY, '#fde047', 26, 320);
      spawnBurst(originX, originY, '#fb7185', 20, 260);

      // Iconic Touhou red [P] and blue [点] auto-collect item shower!
      const total = 28;
      for (let i = 0; i < total; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 120 + Math.random() * 240;
        pickupsRef.current.push({
          x: originX,
          y: originY,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 90,
          age: 0,
          vacuumDelay: 0.34 + i * 0.016,
          tx: vacuumX,
          ty: vacuumY,
          kind: i % 3 === 0 ? 'P' : 'POINT',
          done: false,
        });
      }
    },
  }));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    let raf = 0;
    let last = performance.now();

    const drawStar = (x: number, y: number, r: number, rot: number) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        ctx.lineTo(Math.cos(a) * r * 1.4, Math.sin(a) * r * 1.4);
        ctx.lineTo(Math.cos(a + Math.PI / 4) * r * 0.45, Math.sin(a + Math.PI / 4) * r * 0.45);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

      // Rings
      const rings = ringsRef.current;
      for (let i = rings.length - 1; i >= 0; i--) {
        const rw = rings[i];
        rw.life += dt;
        if (rw.life < 0) continue;
        const p = rw.life / rw.maxLife;
        if (p >= 1) {
          rings.splice(i, 1);
          continue;
        }
        const eased = 1 - Math.pow(1 - p, 3);
        const radius = rw.r + (rw.maxR - rw.r) * eased;
        ctx.save();
        ctx.globalAlpha = (1 - p) * 0.85;
        ctx.strokeStyle = rw.color;
        ctx.lineWidth = rw.lineWidth * (1 - p * 0.65);
        ctx.shadowBlur = 16;
        ctx.shadowColor = rw.color;
        ctx.beginPath();
        ctx.arc(rw.x, rw.y, radius, 0, Math.PI * 2);
        ctx.stroke();

        if (rw.ornate) {
          // Inner spinning hexagram magic circle
          ctx.translate(rw.x, rw.y);
          ctx.rotate(p * 2.2);
          ctx.lineWidth = 2.2;
          for (let tri = 0; tri < 2; tri++) {
            ctx.beginPath();
            for (let k = 0; k < 3; k++) {
              const a = (k * Math.PI * 2) / 3 + (tri * Math.PI) / 3;
              const px = Math.cos(a) * radius * 0.72;
              const py = Math.sin(a) * radius * 0.72;
              if (k === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.closePath();
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      // Electric Graze Arcs
      const arcs = arcsRef.current;
      for (let i = arcs.length - 1; i >= 0; i--) {
        const a = arcs[i];
        a.life += dt;
        const p = a.life / a.maxLife;
        if (p >= 1) {
          arcs.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = 1 - p;
        ctx.strokeStyle = '#67e8f9';
        ctx.lineWidth = 2.5;
        ctx.shadowBlur = 10;
        ctx.shadowColor = '#22d3ee';
        ctx.beginPath();
        ctx.moveTo(a.x1, a.y1);
        const segs = 5;
        for (let s = 1; s < segs; s++) {
          const f = s / segs;
          ctx.lineTo(
            a.x1 + (a.x2 - a.x1) * f + (Math.random() - 0.5) * 24,
            a.y1 + (a.y2 - a.y1) * f + (Math.random() - 0.5) * 24,
          );
        }
        ctx.lineTo(a.x2, a.y2);
        ctx.stroke();
        ctx.restore();
      }

      // Homing Projectiles (ofuda / star bullets / knives)
      const projs = projectilesRef.current;
      for (let i = projs.length - 1; i >= 0; i--) {
        const pr = projs[i];
        pr.t += dt * pr.speed;
        if (pr.t < 0) continue;
        if (pr.t >= 1) {
          spawnBurst(pr.tx, pr.ty, pr.color, 9, 170);
          ringsRef.current.push({
            x: pr.tx,
            y: pr.ty,
            r: 4,
            maxR: 34 + pr.size * 2,
            life: 0,
            maxLife: 0.24,
            color: pr.color,
            lineWidth: 3,
          });
          projs.splice(i, 1);
          continue;
        }
        const u = 1 - pr.t;
        const nx = u * u * pr.sx + 2 * u * pr.t * pr.cx + pr.t * pr.t * pr.tx;
        const ny = u * u * pr.sy + 2 * u * pr.t * pr.cy + pr.t * pr.t * pr.ty;
        const ang = Math.atan2(ny - pr.y, nx - pr.x);
        pr.x = nx;
        pr.y = ny;
        pr.trail.push({ x: nx, y: ny });
        if (pr.trail.length > 8) pr.trail.shift();

        // Trail
        if (pr.trail.length > 1) {
          ctx.save();
          ctx.strokeStyle = pr.color;
          ctx.lineCap = 'round';
          for (let j = 1; j < pr.trail.length; j++) {
            const frac = j / pr.trail.length;
            ctx.globalAlpha = frac * 0.65;
            ctx.lineWidth = pr.size * frac * 0.9;
            ctx.beginPath();
            ctx.moveTo(pr.trail[j - 1].x, pr.trail[j - 1].y);
            ctx.lineTo(pr.trail[j].x, pr.trail[j].y);
            ctx.stroke();
          }
          ctx.restore();
        }

        // Core bullet (classic bright white Touhou core inside colored halo!)
        ctx.save();
        ctx.translate(pr.x, pr.y);
        ctx.rotate(ang);
        ctx.shadowBlur = 14;
        ctx.shadowColor = pr.color;
        ctx.fillStyle = pr.color;
        if (pr.suit === 'hearts') {
          // Glowing shrine ofuda rectangle
          ctx.fillRect(-pr.size * 1.4, -pr.size * 0.72, pr.size * 2.8, pr.size * 1.44);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(-pr.size * 0.9, -pr.size * 0.36, pr.size * 1.8, pr.size * 0.72);
        } else if (pr.suit === 'spades') {
          // Silver throwing knife needle
          ctx.beginPath();
          ctx.moveTo(pr.size * 2, 0);
          ctx.lineTo(-pr.size * 1.2, -pr.size * 0.65);
          ctx.lineTo(-pr.size * 0.6, 0);
          ctx.lineTo(-pr.size * 1.2, pr.size * 0.65);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(pr.size * 0.3, 0, pr.size * 0.35, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Classic round glowing Touhou danmaku orb
          ctx.beginPath();
          ctx.arc(0, 0, pr.size, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(0, 0, pr.size * 0.56, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Particles
      const parts = particlesRef.current;
      for (let i = parts.length - 1; i >= 0; i--) {
        const pt = parts[i];
        pt.life += dt;
        const p = pt.life / pt.maxLife;
        if (p >= 1) {
          parts.splice(i, 1);
          continue;
        }
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vx *= 0.94;
        pt.vy *= 0.94;
        pt.rot += pt.vr * dt;

        ctx.save();
        ctx.globalAlpha = 1 - p;
        ctx.fillStyle = pt.color;
        if (pt.shape === 'star') {
          drawStar(pt.x, pt.y, pt.size * (1 - p * 0.4), pt.rot);
        } else {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.size * (1 - p * 0.5), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Auto-collect [P] / [点] pickup items
      const pickups = pickupsRef.current;
      for (let i = pickups.length - 1; i >= 0; i--) {
        const pk = pickups[i];
        pk.age += dt;
        if (pk.age < pk.vacuumDelay) {
          pk.vy += 380 * dt;
          pk.x += pk.vx * dt;
          pk.y += pk.vy * dt;
          pk.vx *= 0.96;
        } else {
          const dx = pk.tx - pk.x;
          const dy = pk.ty - pk.y;
          const d = Math.hypot(dx, dy);
          if (d < 20 || pk.age > 2.2) {
            spawnBurst(pk.x, pk.y, pk.kind === 'P' ? '#fb7185' : '#60a5fa', 3, 70);
            pickups.splice(i, 1);
            continue;
          }
          const spd = 950 * dt;
          pk.x += (dx / d) * spd;
          pk.y += (dy / d) * spd;
        }

        ctx.save();
        ctx.translate(pk.x, pk.y);
        const isP = pk.kind === 'P';
        ctx.fillStyle = isP ? '#e11d48' : '#2563eb';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.fillRect(-10, -10, 20, 20);
        ctx.strokeRect(-10, -10, 20, 20);
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 12px "Noto Sans KR", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(isP ? 'P' : '点', 0, 1);
        ctx.restore();
      }

      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return <canvas ref={canvasRef} className="vfx-overlay-canvas" aria-hidden="true" />;
});

DanmakuVfx.displayName = 'DanmakuVfx';
