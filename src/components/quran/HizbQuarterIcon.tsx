// src/components/quran/HizbQuarterIcon.tsx
// Progress through the hizb, as in printed mushafs: a circle filled a
// quarter, a half, three quarters, or fully.

export default function HizbQuarterIcon({ quarter, className }: { quarter: number; className?: string }) {
  if (quarter < 1 || quarter > 4) return null;
  const r = 6;
  // The filled wedge, clockwise from 12 o'clock
  const angle = (quarter / 4) * 2 * Math.PI;
  const x = 8 + r * Math.sin(angle);
  const y = 8 - r * Math.cos(angle);
  const wedge = quarter === 4 ? null : `M8 8 L8 ${8 - r} A${r} ${r} 0 ${quarter > 2 ? 1 : 0} 1 ${x.toFixed(2)} ${y.toFixed(2)} Z`;
  return (
    <svg viewBox="0 0 16 16" className={className} width="1em" height="1em" role="img" aria-label={`Quarter ${quarter} of 4`}>
      <circle cx="8" cy="8" r={r} fill={quarter === 4 ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.4" />
      {wedge && <path d={wedge} fill="currentColor" />}
    </svg>
  );
}
