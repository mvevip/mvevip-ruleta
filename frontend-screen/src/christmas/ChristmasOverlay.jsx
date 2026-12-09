import React, { useEffect, useMemo, useRef, useState } from 'react';
import './christmas.css';
import { isChristmasSeason } from './christmas';

const COLORS = ['#EF4444', '#FACC15', '#22C55E', '#3B82F6'];

/** Un tramo de guirnalda (140x44): ramas de pino, moño rojo en la unión y 3 bombillos que titilan. */
function GarlandSegment({ index, height }) {
  const w = (height * 140) / 44;
  // puntos de la curva Q(0,4)(70,40)(140,4) en t = .25 / .5 / .75
  const bulbs = [[35, 17.5], [70, 22], [105, 17.5]];
  return (
    <svg width={w} height={height} viewBox="0 0 140 44" style={{ flex: '0 0 auto', overflow: 'visible' }}>
      <path d="M-2 4 Q70 40 142 4" fill="none" stroke="#0F3D22" strokeWidth="8" strokeLinecap="round" />
      <path d="M-2 4 Q70 40 142 4" fill="none" stroke="#1F7A3A" strokeWidth="5" strokeLinecap="round" strokeDasharray="3 2" />
      <path d="M-2 3 Q70 38 142 3" fill="none" stroke="#4ADE80" strokeWidth="1.4" strokeLinecap="round" strokeDasharray="1 4" opacity=".8" />
      {bulbs.map(([x, y], k) => {
        const col = COLORS[(index * 3 + k) % 4];
        const delay = ((index * 3 + k) % 7) * 0.35;
        return (
          <g key={k}>
            <line x1={x} y1={y} x2={x} y2={y + 4} stroke="#0F3D22" strokeWidth="1.2" />
            <circle className="xmas-glow" cx={x} cy={y + 10} r="8.5" fill={col} opacity=".5" style={{ animationDelay: `${delay}s` }} />
            <rect x={x - 1.8} y={y + 3} width="3.6" height="2.6" rx=".6" fill="#6B7280" />
            <ellipse className="xmas-bulb" cx={x} cy={y + 9.5} rx="3.3" ry="4.4" fill={col} style={{ animationDelay: `${delay}s` }} />
            <ellipse cx={x - 1} cy={y + 8} rx=".9" ry="1.4" fill="#fff" opacity=".7" />
          </g>
        );
      })}
      {/* moño rojo en la unión */}
      <g transform="translate(0 5)">
        <path d="M0 0 L-8 -4 L-8 4 Z" fill="#DC2626" />
        <path d="M0 0 L8 -4 L8 4 Z" fill="#B91C1C" />
        <circle cx="0" cy="0" r="2.6" fill="#EF4444" />
        <path d="M-1 2 L-4 10 M1 2 L4 10" stroke="#DC2626" strokeWidth="2" strokeLinecap="round" />
      </g>
    </svg>
  );
}

function GarlandRow({ length, height, offset = 0 }) {
  const w = (height * 140) / 44;
  const n = Math.ceil(length / w) + 1;
  return Array.from({ length: n }).map((_, i) => <GarlandSegment key={i} index={i + offset} height={height} />);
}

/** Racimo de bombillos grandes que cuelga de una esquina. */
function CornerBulbs({ size, corner }) {
  const flip = {
    tl: 'none', tr: 'scaleX(-1)', bl: 'scaleY(-1)', br: 'scale(-1,-1)'
  }[corner];
  const pos = {
    tl: { left: 0, top: 0 }, tr: { right: 0, top: 0 }, bl: { left: 0, bottom: 0 }, br: { right: 0, bottom: 0 }
  }[corner];
  const items = [
    { x: 20, y: 52, c: COLORS[0], d: 0 },
    { x: 46, y: 70, c: COLORS[1], d: 0.5 },
    { x: 72, y: 50, c: COLORS[2], d: 1 },
    { x: 92, y: 26, c: COLORS[3], d: 1.5 }
  ];
  return (
    <svg className="xmas-corner" width={size} height={size} viewBox="0 0 110 110" style={{ ...pos, transform: flip, overflow: 'visible' }}>
      <path d="M0 6 Q40 12 60 20 Q80 28 108 6" fill="none" stroke="#0F3D22" strokeWidth="2.2" />
      {items.map((b, i) => (
        <g key={i}>
          <line x1={b.x} y1={i === 3 ? 14 : 10} x2={b.x} y2={b.y - 11} stroke="#0F3D22" strokeWidth="1.6" />
          <circle className="xmas-glow" cx={b.x} cy={b.y} r="17" fill={b.c} opacity=".5" style={{ animationDelay: `${b.d}s` }} />
          <rect x={b.x - 3.5} y={b.y - 12} width="7" height="5" rx="1" fill="#6B7280" />
          <ellipse className="xmas-bulb" cx={b.x} cy={b.y} rx="7.5" ry="10" fill={b.c} style={{ animationDelay: `${b.d}s` }} />
          <ellipse cx={b.x - 2.5} cy={b.y - 3} rx="1.8" ry="3" fill="#fff" opacity=".65" />
        </g>
      ))}
    </svg>
  );
}

/** Nieve en canvas: copos pequeños y translúcidos que bajan despacio, con borde azulado para verse también sobre fondos claros. */
function Snow() {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let w = 0; let h = 0; let flakes = []; let raf = 0; let last = 0;
    const dprCap = 1.5;

    const build = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const scale = Math.min(2.2, Math.max(0.8, Math.min(w, h) / 700));
      const count = Math.round(Math.min(110, Math.max(30, (w * h) / 17000)) * (reduce ? 0.5 : 1));
      flakes = Array.from({ length: count }).map(() => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: (0.9 + Math.random() * 2.6) * scale,
        vy: (14 + Math.random() * 26) * scale,
        sway: 8 + Math.random() * 18,
        phase: Math.random() * Math.PI * 2,
        freq: 0.25 + Math.random() * 0.5,
        a: 0.45 + Math.random() * 0.4
      }));
    };

    const frame = (t) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (t - (last || t)) / 1000);
      last = t;
      ctx.clearRect(0, 0, w, h);
      for (const f of flakes) {
        f.y += f.vy * dt;
        f.phase += f.freq * dt;
        if (f.y - f.r > h) { f.y = -f.r * 2; f.x = Math.random() * w; }
        const x = f.x + (reduce ? 0 : Math.sin(f.phase) * f.sway);
        ctx.beginPath();
        ctx.arc(x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,255,255,${f.a})`;
        ctx.fill();
        ctx.lineWidth = 0.8;
        ctx.strokeStyle = `rgba(110,150,205,${f.a * 0.7})`;
        ctx.stroke();
      }
    };

    build();
    raf = requestAnimationFrame(frame);
    const onResize = () => build();
    const onVis = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) { last = 0; raf = requestAnimationFrame(frame); }
    };
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);
  return <canvas ref={ref} className="xmas-snow" />;
}

/** Capa navideña global: nieve, guirnaldas en los bordes y bombillos en las esquinas. No bloquea toques. */
export default function ChristmasOverlay() {
  const [dim, setDim] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => {
    const on = () => setDim({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  const active = useMemo(() => isChristmasSeason(), []);
  if (!active) return null;

  const { w, h } = dim;
  const vmin = Math.min(w, h);
  const small = w < 700;
  const gh = Math.round(Math.min(44, Math.max(18, vmin * 0.034))); // alto de la guirnalda (px)
  const sideH = Math.round(gh * (small ? 0.75 : 0.85));
  const cornerSize = Math.round(gh * 1.9);

  return (
    <div className="xmas-layer" aria-hidden="true">
      <Snow />
      <div className="xmas-garland-top" style={{ width: w }}>
        <GarlandRow length={w} height={gh} />
      </div>
      {w >= 700 && (
        <div className="xmas-garland-bottom" style={{ width: w }}>
          <GarlandRow length={w} height={gh} offset={5} />
        </div>
      )}
      <div className="xmas-garland-side" style={{ left: 0, width: h, transform: 'rotate(-90deg) translateX(-100%)' }}>
        <GarlandRow length={h} height={sideH} offset={2} />
      </div>
      <div className="xmas-garland-side" style={{ left: w, width: h, transform: 'rotate(90deg)' }}>
        <GarlandRow length={h} height={sideH} offset={3} />
      </div>
      <CornerBulbs size={cornerSize} corner="tl" />
      {/* Esquina superior derecha sin racimo: ahí van los controles del video (volumen, silencio, cerrar) */}
      {w >= 700 && <CornerBulbs size={cornerSize} corner="bl" />}
      {w >= 700 && <CornerBulbs size={cornerSize} corner="br" />}
    </div>
  );
}
