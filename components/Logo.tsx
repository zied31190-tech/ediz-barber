// Logo Ediz Barber : "EB" dans un hexagone blanc lumineux (rappel des néons du salon).
export function LogoMark({ size = 44, glow = true }: { size?: number; glow?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 200 200"
      aria-hidden="true"
      style={glow ? { filter: 'drop-shadow(0 0 6px rgba(255,255,255,0.4))' } : undefined}
    >
      <polygon points="100,10 178,55 178,145 100,190 22,145 22,55" fill="none" stroke="#FFFFFF" strokeWidth="10" strokeLinejoin="round" />
      <text x="100" y="124" textAnchor="middle" fontFamily="Space Grotesk, sans-serif" fontWeight="700" fontSize="68" fill="#FFFFFF">
        EB
      </text>
    </svg>
  );
}

export function LogoHeader() {
  return (
    <a href="/" className="row" style={{ textDecoration: 'none', color: 'inherit' }} aria-label="Ediz Barber, accueil">
      <LogoMark />
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <span className="display" style={{ fontWeight: 700, fontSize: 18, letterSpacing: 3 }}>EDIZ BARBER</span>
        <span className="muted" style={{ fontSize: 12, letterSpacing: 3 }}>AUTERIVE</span>
      </div>
    </a>
  );
}

export function InstagramIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="1" />
    </svg>
  );
}

export function BackIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M15 18l-6-6 6-6" />
    </svg>
  );
}
