import React, { useEffect, useRef } from 'react';

export type BackdropTheme = 'title' | 'twilight' | 'glacier' | 'scarlet' | 'kourindou' | 'extra';

interface Props {
  theme: BackdropTheme;
  intensity?: number; // 0..1 combo heat
  reducedMotion?: boolean;
}

interface PopPalette {
  bg: string;
  dotColor: string;
  rings: string[];
  confetti: string[];
  circleStroke: string;
}

const PALETTES: Record<BackdropTheme, PopPalette> = {
  title: {
    bg: '#f7f8fb',
    dotColor: 'rgba(59, 130, 246, 0.16)',
    rings: ['#5fd3f3', '#fbcfe8', '#93c5fd', '#bef264', '#fdba74'],
    confetti: ['#fb923c', '#a3e635', '#38bdf8', '#f472b6', '#dc2626'],
    circleStroke: 'rgba(34, 31, 44, 0.1)',
  },
  twilight: {
    bg: '#eef0fa',
    dotColor: 'rgba(99, 102, 241, 0.18)',
    rings: ['#a5b4fc', '#c4b5fd', '#7dd3fc', '#fde68a', '#f9a8d4'],
    confetti: ['#6366f1', '#facc15', '#38bdf8', '#f472b6', '#a78bfa'],
    circleStroke: 'rgba(39, 36, 68, 0.12)',
  },
  glacier: {
    bg: '#edf9ff',
    dotColor: 'rgba(14, 165, 233, 0.18)',
    rings: ['#67e8f9', '#7dd3fc', '#93c5fd', '#bbf7d0', '#fef08a'],
    confetti: ['#06b6d4', '#3b82f6', '#a3e635', '#facc15', '#38bdf8'],
    circleStroke: 'rgba(15, 58, 92, 0.12)',
  },
  scarlet: {
    bg: '#fdf2f4',
    dotColor: 'rgba(225, 29, 72, 0.15)',
    rings: ['#fda4af', '#fecdd3', '#fb7185', '#fde68a', '#93c5fd'],
    confetti: ['#e11d48', '#fb923c', '#f43f5e', '#facc15', '#2563eb'],
    circleStroke: 'rgba(90, 20, 38, 0.13)',
  },
  kourindou: {
    bg: '#faf6ec',
    dotColor: 'rgba(217, 119, 6, 0.15)',
    rings: ['#fde68a', '#fed7aa', '#bbf7d0', '#bfdbfe', '#fbcfe8'],
    confetti: ['#f59e0b', '#fb923c', '#10b981', '#3b82f6', '#e11d48'],
    circleStroke: 'rgba(68, 48, 22, 0.11)',
  },
  extra: {
    bg: '#f8f0ff',
    dotColor: 'rgba(168, 85, 247, 0.17)',
    rings: ['#e879f9', '#67e8f9', '#bef264', '#fda4af', '#fde047'],
    confetti: ['#d946ef', '#06b6d4', '#84cc16', '#f43f5e', '#f97316'],
    circleStroke: 'rgba(56, 24, 78, 0.13)',
  },
};

/**
 * Kinetic Pop-Flat Japanese TV Anime Graphic Background
 * Inspired by bold segmented concentric pastel arcs, halftone dot sweeps,
 * crisp geometric confetti shapes, and clean flat Touhou magic circle outlines.
 */
export const ShaderBackdrop: React.FC<Props> = ({ theme, intensity = 0, reducedMotion = false }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const themeRef = useRef<BackdropTheme>(theme);
  const heatRef = useRef(intensity);
  const reducedRef = useRef(reducedMotion);

  themeRef.current = theme;
  heatRef.current = intensity;
  reducedRef.current = reducedMotion;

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

    // Deterministic segmented arcs echoing the anime key-visual sky
    const arcRings = [
      { rFactor: 0.28, width: 22, speed: 0.08, segs: 12, gap: 0.11 },
      { rFactor: 0.39, width: 32, speed: -0.055, segs: 16, gap: 0.08 },
      { rFactor: 0.51, width: 26, speed: 0.04, segs: 14, gap: 0.12 },
      { rFactor: 0.64, width: 40, speed: -0.032, segs: 18, gap: 0.07 },
      { rFactor: 0.78, width: 30, speed: 0.024, segs: 15, gap: 0.1 },
    ];

    // Floating crisp flat geometric confetti (triangles, pills, squares, halftone crosses)
    const count = window.innerWidth < 768 ? 20 : 32;
    const confetti = Array.from({ length: count }, (_, i) => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      size: 7 + (i % 5) * 4.5,
      kind: (i % 4) as 0 | 1 | 2 | 3, // 0=tri, 1=pill, 2=diamond, 3=dotCluster
      colorIdx: i % 5,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.9,
      vx: -16 + Math.random() * 32,
      vy: -12 - Math.random() * 22,
      phase: Math.random() * Math.PI * 2,
    }));

    let raf = 0;
    let t = 0;
    let last = performance.now();

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const speedMult = reducedRef.current ? 0.1 : 1 + heatRef.current * 1.65;
      t += dt * speedMult;

      const w = window.innerWidth;
      const h = window.innerHeight;
      const pal = PALETTES[themeRef.current];
      const diag = Math.hypot(w, h);

      // Clean matte flat paper base
      ctx.fillStyle = pal.bg;
      ctx.fillRect(0, 0, w, h);

      // Subtle repeating anime manga halftone dot grid (bottom-right & top-left diagonal waves)
      const spacing = w < 768 ? 28 : 34;
      ctx.fillStyle = pal.dotColor;
      for (let gx = (t * 6) % spacing; gx < w + spacing; gx += spacing) {
        for (let gy = 0; gy < h + spacing; gy += spacing) {
          const wave = Math.sin(gx * 0.008 + gy * 0.007 - t * 0.45);
          if (wave > -0.15) {
            const rad = 1.4 + (wave + 0.15) * 2.1;
            ctx.beginPath();
            ctx.arc(gx, gy, rad, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // Centered sweeping pop-anime segmented rainbow arcs (slightly top-center anchored like a wide anime lens!)
      const cx = w * (w >= 960 ? 0.58 : 0.5);
      const cy = h * 0.34;
      ctx.save();
      ctx.translate(cx, cy);
      for (let ri = 0; ri < arcRings.length; ri++) {
        const ring = arcRings[ri];
        const radius = diag * ring.rFactor;
        const step = (Math.PI * 2) / ring.segs;
        const baseRot = t * ring.speed + ri * 0.5;
        ctx.lineWidth = ring.width * (w < 768 ? 0.72 : 1);
        ctx.lineCap = 'butt';

        for (let s = 0; s < ring.segs; s++) {
          // Leave playful airy white gaps so canvas stays bright & crisp
          if ((s + ri * 2) % 3 === 1) continue;
          const a0 = baseRot + s * step + ring.gap;
          const a1 = baseRot + (s + 1) * step - ring.gap;
          ctx.strokeStyle = pal.rings[(s + ri) % pal.rings.length];
          ctx.globalAlpha = 0.28 + heatRef.current * 0.14;
          ctx.beginPath();
          ctx.arc(0, 0, radius, a0, a1);
          ctx.stroke();
        }

        // Thin clean architectural ink ring (echoing Touhou magic circles + anime sky lines)
        ctx.globalAlpha = 1;
        ctx.strokeStyle = pal.circleStroke;
        ctx.lineWidth = 1.4;
        ctx.setLineDash(ri % 2 === 0 ? [12, 8] : []);
        ctx.beginPath();
        ctx.arc(0, 0, radius - ring.width * 0.55, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Clean geometric radial spokes (subtle anime perspective grid)
      ctx.strokeStyle = pal.circleStroke;
      ctx.lineWidth = 1.2;
      for (let k = 0; k < 12; k++) {
        const a = (k * Math.PI) / 6 + t * 0.018;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * diag * 0.14, Math.sin(a) * diag * 0.14);
        ctx.lineTo(Math.cos(a) * diag * 0.85, Math.sin(a) * diag * 0.85);
        ctx.stroke();
      }
      ctx.restore();

      // Floating diagonal pop halftone dot strips (signature motif from the reference!)
      ctx.save();
      const stripCols = 8;
      const stripRows = 3;
      const stripX = w * 0.78;
      const stripY = h * 0.72;
      ctx.translate(stripX, stripY);
      ctx.rotate(-0.24);
      ctx.fillStyle = pal.confetti[2];
      ctx.globalAlpha = 0.22;
      for (let r = 0; r < stripRows; r++) {
        for (let c = 0; c < stripCols; c++) {
          ctx.beginPath();
          ctx.ellipse(c * 18, r * 16, 4.5, 8.5, 0.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      // Flat geometric confetti shapes
      for (const cf of confetti) {
        cf.phase += dt * 1.4;
        cf.x += (cf.vx + Math.sin(cf.phase) * 10) * dt * (reducedRef.current ? 0.1 : 1);
        cf.y += cf.vy * dt * (reducedRef.current ? 0.1 : 1);
        cf.rot += cf.vr * dt * (reducedRef.current ? 0.1 : 1);

        if (cf.y < -30) {
          cf.y = h + 24;
          cf.x = Math.random() * w;
        }
        if (cf.x < -30) cf.x = w + 24;
        if (cf.x > w + 30) cf.x = -24;

        ctx.save();
        ctx.translate(cf.x, cf.y);
        ctx.rotate(cf.rot);
        ctx.globalAlpha = 0.42 + heatRef.current * 0.22;
        ctx.fillStyle = pal.confetti[cf.colorIdx];
        const sz = cf.size;
        if (cf.kind === 0) {
          // Sharp pop triangle
          ctx.beginPath();
          ctx.moveTo(0, -sz);
          ctx.lineTo(sz * 0.9, sz * 0.75);
          ctx.lineTo(-sz * 0.9, sz * 0.75);
          ctx.closePath();
          ctx.fill();
        } else if (cf.kind === 1) {
          // Rounded pill bar
          ctx.beginPath();
          ctx.roundRect(-sz * 1.15, -sz * 0.36, sz * 2.3, sz * 0.72, sz * 0.36);
          ctx.fill();
        } else if (cf.kind === 2) {
          // Flat diamond / sparkle
          ctx.beginPath();
          ctx.moveTo(0, -sz);
          ctx.lineTo(sz * 0.7, 0);
          ctx.lineTo(0, sz);
          ctx.lineTo(-sz * 0.7, 0);
          ctx.closePath();
          ctx.fill();
        } else {
          // 2x2 pop checker pixel cluster (like the neon lime squares in reference!)
          const u = sz * 0.48;
          ctx.fillRect(-u, -u, u - 1, u - 1);
          ctx.fillRect(1, -u, u - 1, u - 1);
          ctx.fillRect(-u, 1, u - 1, u - 1);
          ctx.fillRect(1, 1, u - 1, u - 1);
        }
        ctx.restore();
      }

      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <div className={`shader-backdrop theme-${theme}`} aria-hidden="true">
      <canvas ref={canvasRef} className="shader-canvas" />
    </div>
  );
};
