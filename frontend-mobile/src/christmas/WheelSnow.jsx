import React, { useMemo } from 'react';
import './christmas.css';
import { isChristmasSeason } from './christmas';

/**
 * Nieve acumulada sobre el borde superior de la ruleta. Va FUERA del grupo que gira (queda fija arriba,
 * como nieve que se asienta). `size` = lado del viewBox de la ruleta, `rim` = radio exterior del aro.
 */
export default function WheelSnow({ size = 680, rim = 326, height = 28, spanDeg = 130, className = '', style }) {
  const on = isChristmasSeason();
  const geo = useMemo(() => {
    const c = size / 2;
    const half = spanDeg / 2;
    const outer = [];
    const inner = [];
    for (let a = -half; a <= half + 0.001; a += 1) {
      const t = a / half; // -1..1
      const env = Math.pow(Math.cos((Math.PI / 2) * t), 0.9);
      const lumps = 0.78 + 0.16 * Math.sin(a * 0.55) + 0.1 * Math.sin(a * 1.15 + 1.3) + 0.06 * Math.sin(a * 2.3);
      const h = height * env * lumps;
      const rad = (a - 0) * Math.PI / 180; // 0° = arriba
      const ro = rim + h;
      const ri = rim - 3 - 6 * env;
      outer.push([c + ro * Math.sin(rad), c - ro * Math.cos(rad)]);
      inner.push([c + ri * Math.sin(rad), c - ri * Math.cos(rad)]);
    }
    const pts = outer.concat(inner.reverse());
    const d = 'M' + pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' L') + ' Z';
    // brillitos sobre la nieve
    const sparks = [-38, -17, 9, 31, 47].map((a, i) => {
      const rad = (a * Math.PI) / 180;
      const r = rim + height * 0.45 * Math.cos((Math.PI / 2) * (a / half));
      return { x: c + r * Math.sin(rad), y: c - r * Math.cos(rad), delay: i * 0.7 };
    });
    // montoncitos laterales (bolas de nieve) en las puntas
    const clumps = [-half + 3, half - 3, -half + 11, half - 11].map((a) => {
      const rad = (a * Math.PI) / 180;
      return { x: c + (rim + 1) * Math.sin(rad), y: c - (rim + 1) * Math.cos(rad), r: 4 + Math.abs(Math.sin(a)) * 2 };
    });
    return { d, sparks, clumps, c };
  }, [size, rim, height, spanDeg]);

  if (!on) return null;
  return (
    <svg
      className={`wheel-snow ${className}`}
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      style={style}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="snowFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="70%" stopColor="#F1F7FF" />
          <stop offset="100%" stopColor="#CFE0F5" />
        </linearGradient>
      </defs>
      <g className="snow-cap">
        <path d={geo.d} fill="rgba(20,50,90,0.28)" transform="translate(0 3)" />
        <path d={geo.d} fill="url(#snowFill)" stroke="#FFFFFF" strokeWidth="3" strokeLinejoin="round" />
        {geo.clumps.map((k, i) => (
          <circle key={i} cx={k.x} cy={k.y} r={k.r} fill="#FFFFFF" stroke="#DCE9F8" strokeWidth="1" />
        ))}
      </g>
      {geo.sparks.map((s, i) => (
        <circle key={i} className="snow-spark" cx={s.x} cy={s.y} r="2.4" fill="#FFFFFF" style={{ animationDelay: `${s.delay}s` }} />
      ))}
    </svg>
  );
}
