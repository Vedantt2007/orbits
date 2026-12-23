import { useEffect, useRef } from 'react';
import { BODIES } from '../data/bodies';

interface Props {
  selectedId: string | null;
  onSelect: (id: string) => void;
  paused: boolean;
  speed: number;
  labelsVisible: boolean;
  orbitsVisible: boolean;
}

/** Interactive 2D orbital map used when WebGL is unavailable or its context is lost. */
export default function FallbackOrbitCanvas({ selectedId, onSelect, paused, speed, labelsVisible, orbitsVisible }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef({ selectedId, paused, speed, labelsVisible, orbitsVisible });
  stateRef.current = { selectedId, paused, speed, labelsVisible, orbitsVisible };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let t = 0;
    let last = performance.now();
    let positions: { id: string; x: number; y: number; r: number }[] = [];

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const s = stateRef.current;
      if (!s.paused) t += dt * s.speed;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#08090d';
      ctx.fillRect(0, 0, w, h);

      const cx = w * 0.5;
      const cy = h * 0.52;
      const scale = Math.min(w / 2.4, h * 0.78) / 205;

      // Orbits
      const orbitBodies = BODIES.filter((b) => b.category === 'planet' || b.category === 'dwarf');
      for (const b of orbitBodies) {
        if (s.orbitsVisible) {
          ctx.beginPath();
          ctx.ellipse(cx, cy, b.orbitR * scale, b.orbitR * scale * 0.86, 0, 0, Math.PI * 2);
          ctx.strokeStyle = b.id === s.selectedId ? 'rgba(245,166,35,0.85)' : 'rgba(255,255,255,0.11)';
          ctx.lineWidth = b.id === s.selectedId ? 1.6 : 1;
          ctx.stroke();
        }
      }

      // Sun
      const sunR = Math.max(12, 12 * scale);
      const grad = ctx.createRadialGradient(cx, cy, sunR * 0.2, cx, cy, sunR * 2.6);
      grad.addColorStop(0, 'rgba(255,190,80,0.9)');
      grad.addColorStop(0.4, 'rgba(255,120,20,0.25)');
      grad.addColorStop(1, 'rgba(255,100,10,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, sunR * 2.6, 0, Math.PI * 2);
      ctx.fill();

      positions = [];

      for (const b of BODIES) {
        let x = cx;
        let y = cy;
        let r = b.id === 'sun' ? sunR : Math.max(3.5, b.sceneR * scale * 1.35);
        if (b.orbitR > 0 && b.category !== 'moon') {
          const period = Math.max(30, Math.abs(b.orbitalPeriodDays));
          const omega = 0.08 * Math.pow(365 / period, 0.45);
          const a = b.name.length * 1.7 + t * omega;
          x = cx + Math.cos(a) * b.orbitR * scale;
          y = cy + Math.sin(a) * b.orbitR * scale * 0.86;
        } else if (b.parentId && b.category === 'moon') {
          // Skip separate moon dots on overview to avoid crowding; label parent with moon count
          continue;
        }

        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = b.color;
        ctx.fill();
        if (b.id === s.selectedId) {
          ctx.beginPath();
          ctx.arc(x, y, r + 5, 0, Math.PI * 2);
          ctx.strokeStyle = '#f5a623';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
        positions.push({ id: b.id, x, y, r: Math.max(r, 14) });
      }

      if (s.labelsVisible) {
        ctx.font = '500 11px "JetBrains Mono", monospace';
        for (const b of BODIES.filter((x) => x.category !== 'moon')) {
          const p = positions.find((pp) => pp.id === b.id);
          if (!p) continue;
          ctx.fillStyle = b.id === s.selectedId ? '#f5a623' : '#d6d4cd';
          ctx.fillText(b.name.toUpperCase(), p.x + 12, p.y - 8);
        }
      }
    };

    const onClick = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      for (const p of positions) {
        if (Math.hypot(x - p.x, y - p.y) <= p.r + 6) {
          onSelect(p.id);
          return;
        }
      }
    };

    canvas.addEventListener('click', onClick);
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      canvas.removeEventListener('click', onClick);
    };
  }, [onSelect]);

  return <canvas ref={canvasRef} className="block h-full w-full cursor-pointer" aria-label="2D orbital map fallback" />;
}
