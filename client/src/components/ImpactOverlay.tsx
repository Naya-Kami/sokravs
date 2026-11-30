import React, { useEffect, useRef } from 'react';

export interface ImpactBurst {
  id: string;
  kind: 'summon' | 'victory' | 'hall_of_fame';
}

interface ImpactOverlayProps {
  burst: ImpactBurst | null;
  disabled?: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  rot: number;
  vrot: number;
  shape: 'rect' | 'spark';
}

const PALETTES: Record<ImpactBurst['kind'], string[]> = {
  summon: ['#f7dc88', '#e5a93c', '#ff7b47', '#fff6d6'],
  victory: ['#f7dc88', '#52c49b', '#e5a93c', '#fff6d6'],
  hall_of_fame: ['#f9e08a', '#e3a535', '#f26b4e', '#6cc8e8', '#fff8e1'],
};

const ImpactOverlay: React.FC<ImpactOverlayProps> = ({ burst, disabled }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!burst || disabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const palette = PALETTES[burst.kind];
    const count = burst.kind === 'hall_of_fame' ? 95 : burst.kind === 'victory' ? 55 : 42;
    const originX = w / 2;
    const originY = burst.kind === 'hall_of_fame' ? h * 0.32 : h * 0.44;

    const particles: Particle[] = Array.from({ length: count }, () => {
      const angle = Math.random() * Math.PI * 2;
      const speed = (burst.kind === 'summon' ? 6 : 4) + Math.random() * 11;
      return {
        x: originX + (Math.random() - 0.5) * 80,
        y: originY + (Math.random() - 0.5) * 40,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (burst.kind === 'hall_of_fame' ? 5.5 : 2.5),
        size: 4 + Math.random() * 6,
        color: palette[Math.floor(Math.random() * palette.length)],
        alpha: 1,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.25,
        shape: burst.kind === 'summon' ? 'spark' : 'rect',
      };
    });

    let rafId = 0;
    const start = performance.now();
    const maxMs = burst.kind === 'hall_of_fame' ? 2100 : 1100;

    const tick = (now: number) => {
      const elapsed = now - start;
      ctx.clearRect(0, 0, w, h);

      let alive = false;
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += burst.kind === 'summon' ? 0.16 : 0.22;
        p.vx *= 0.985;
        p.rot += p.vrot;
        p.alpha = Math.max(0, 1 - elapsed / maxMs);

        if (p.alpha > 0.01) {
          alive = true;
          ctx.save();
          ctx.globalAlpha = p.alpha;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          if (p.shape === 'spark') {
            ctx.fillRect(-p.size * 1.4, -1.5, p.size * 2.8, 3);
          } else {
            ctx.fillRect(-p.size / 2, -p.size * 0.35, p.size, p.size * 0.7);
          }
          ctx.restore();
        }
      }

      if (alive && elapsed < maxMs) {
        rafId = requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, w, h);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [burst, disabled]);

  if (!burst || disabled) return null;

  return (
    <div key={burst.id} className="fixed inset-0 pointer-events-none z-[55] overflow-hidden">
      {/* 一瞬のフラッシュ */}
      <div
        className="absolute inset-0 animate-impact-flash"
        style={{
          background:
            burst.kind === 'hall_of_fame'
              ? 'radial-gradient(circle at 50% 35%, rgba(250, 218, 120, 0.52), transparent 68%)'
              : 'radial-gradient(circle at 50% 45%, rgba(255, 226, 150, 0.38), transparent 60%)',
        }}
      />
      <canvas ref={canvasRef} className="w-full h-full block" />
    </div>
  );
};

export default ImpactOverlay;
