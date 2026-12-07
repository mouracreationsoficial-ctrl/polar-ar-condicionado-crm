// Marca da Polar: floco/hélice estilizado (climatização) + nome.
export function Logo({ grande = false }: { grande?: boolean }) {
  const s = grande ? 44 : 34;
  return (
    <span className={`brand${grande ? " brand-grande" : ""}`}>
      <svg width={s} height={s} viewBox="0 0 48 48" aria-hidden="true" className="brand-mark">
        <defs>
          <linearGradient id="polar-g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#4fc3f7" />
            <stop offset="1" stopColor="#1565c0" />
          </linearGradient>
        </defs>
        <rect width="48" height="48" rx="12" fill="url(#polar-g)" />
        <g stroke="#fff" strokeWidth="2.6" strokeLinecap="round" fill="none">
          <path d="M24 10v28M11.9 17l24.2 14M11.9 31l24.2-14" />
          <path d="M20 12.5l4 3.5 4-3.5M20 35.5l4-3.5 4 3.5M13 22.6l5.2 1-1.7 5M35 25.4l-5.2-1 1.7-5M13.2 25.6l5.1-1.3-1.9-4.9M34.8 22.4l-5.1 1.3 1.9 4.9" strokeWidth="2" />
        </g>
      </svg>
      <span className="brand-text">
        POLAR
        <small>Ar Condicionado</small>
      </span>
    </span>
  );
}
