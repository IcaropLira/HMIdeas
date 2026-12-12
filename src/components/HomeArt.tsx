// Ilustrações da Home (0.33): cena da coruja no galho com a lua (cabeçalho) e a coruja de traço do menu lateral.
// SVG próprio, pintado com as cores do tema (destaque e secundária), então acompanha claro/escuro e a cor escolhida.
import { memo } from "react";

const LEAVES: [number, number, number, number][] = [
  [470, 150, 1, -30], [505, 96, 0.8, 20], [560, 222, 1.1, -60], [612, 70, 0.7, 40], [748, 52, 0.9, -15], [800, 238, 1, 70],
  [842, 120, 0.8, -40], [430, 210, 0.7, 10], [700, 268, 0.6, 30], [880, 190, 0.9, -70], [585, 128, 0.55, 15],
];

/** Silhueta da coruja com os pés na origem (altura ~122). */
const OWL_BODY = "M-26 -2C-40 -28 -41 -60 -30 -77C-34 -88 -34 -97 -30 -108L-25 -123L-14 -109C-6 -112 6 -112 14 -109L25 -123L30 -108C34 -97 34 -88 30 -77C41 -60 40 -28 26 -2Z";

export const HeroArt = memo(function HeroArt() {
  return (
    <svg className="hero-art" viewBox="0 0 900 320" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
      <defs>
        <radialGradient id="hm-moon" cx="0.42" cy="0.38" r="0.7">
          <stop offset="0" stopColor="var(--hero-moon-hi)" />
          <stop offset="0.55" stopColor="var(--hero-moon)" />
          <stop offset="1" stopColor="var(--hero-moon-lo)" />
        </radialGradient>
        <radialGradient id="hm-glow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0.35" stopColor="var(--hero-moon)" stopOpacity="0.5" />
          <stop offset="1" stopColor="var(--hero-moon)" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="hm-sky" cx="0.72" cy="0.46" r="0.62">
          <stop offset="0" stopColor="var(--hero-sky)" />
          <stop offset="0.7" stopColor="var(--hero-sky)" stopOpacity="0.55" />
          <stop offset="1" stopColor="var(--hero-sky)" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="hm-fade" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.28" stopColor="#fff" stopOpacity="0.55" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="1" />
        </linearGradient>
        <mask id="hm-mask"><rect width="900" height="320" fill="url(#hm-fade)" /></mask>
        <radialGradient id="hm-eye" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#fff6c8" />
          <stop offset="0.6" stopColor="var(--hero-eye)" />
          <stop offset="1" stopColor="var(--hero-eye)" stopOpacity="0.2" />
        </radialGradient>
      </defs>
      <g mask="url(#hm-mask)">
        <rect width="900" height="320" fill="url(#hm-sky)" />
        <circle cx="650" cy="150" r="190" fill="url(#hm-glow)" />
        <circle cx="650" cy="150" r="112" fill="url(#hm-moon)" />
        <g fill="var(--hero-moon-lo)" opacity="0.35">
          <circle cx="612" cy="118" r="16" /><circle cx="690" cy="182" r="22" /><circle cx="676" cy="104" r="9" /><circle cx="618" cy="196" r="11" />
        </g>
        {/* galho */}
        <g fill="none" stroke="var(--hero-ink)" strokeLinecap="round">
          <path d="M915 96C860 120 812 160 760 190C700 222 620 232 540 246C500 253 460 262 420 280" strokeWidth="16" />
          <path d="M760 190C790 224 806 250 850 268" strokeWidth="9" />
          <path d="M560 243C540 212 534 188 512 168" strokeWidth="7" />
          <path d="M840 136C858 100 872 78 900 60" strokeWidth="8" />
          <path d="M512 168C500 156 488 150 470 150" strokeWidth="4" />
        </g>
        {LEAVES.map(([x, y, s, r], i) => (
          <path key={i} d="M0 0C6 -10 18 -12 26 -6C18 0 8 4 0 0Z" fill={i % 3 ? "var(--hero-leaf)" : "var(--hero-leaf-2)"} transform={`translate(${x} ${y}) rotate(${r}) scale(${s * 1.3})`} />
        ))}
        {/* coruja */}
        <g transform="translate(662 213)">
          <path d={OWL_BODY} fill="var(--hero-ink)" />
          <path d="M-20 -60C-26 -40 -24 -18 -14 -6M20 -60C26 -40 24 -18 14 -6" fill="none" stroke="var(--hero-ink-hi)" strokeWidth="2" strokeLinecap="round" />
          <path d="M-12 -54q4 4 8 0q4 4 8 0q4 4 8 0M-8 -42q4 4 8 0q4 4 8 0M-12 -30q4 4 8 0q4 4 8 0q4 4 8 0M-8 -18q4 4 8 0q4 4 8 0" fill="none" stroke="var(--hero-ink-hi)" strokeWidth="1.4" strokeLinecap="round" opacity="0.55" />
          <path d="M-22 -92C-16 -101 -5 -100 0 -91C5 -100 16 -101 22 -92" fill="none" stroke="var(--hero-ink-hi)" strokeWidth="2" strokeLinecap="round" />
          <circle cx="-11" cy="-88" r="8.5" fill="url(#hm-eye)" /><circle cx="11" cy="-88" r="8.5" fill="url(#hm-eye)" />
          <circle cx="-11" cy="-88" r="3.2" fill="var(--hero-ink)" /><circle cx="11" cy="-88" r="3.2" fill="var(--hero-ink)" />
          <path d="M-3.5 -80L0 -73L3.5 -80Z" fill="var(--hero-eye)" opacity="0.85" />
          <path d="M-14 -1l-3 5M-9 -1l-1 6M9 -1l1 6M14 -1l3 5" stroke="var(--hero-ink)" strokeWidth="3" strokeLinecap="round" />
        </g>
      </g>
    </svg>
  );
});

/** Coruja de traço (menu lateral e estados vazios). */
export const OwlMark = ({ size = 96 }: { size?: number }) => (
  <svg className="owl-mark" viewBox="0 0 100 110" width={size} height={size * 1.1} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M27 92C17 74 17 50 27 38C24 30 25 20 29 12L39 22C46 19 54 19 61 22L71 12C75 20 76 30 73 38C83 50 83 74 73 92" />
    <circle cx="40" cy="40" r="9" /><circle cx="60" cy="40" r="9" />
    <circle cx="40" cy="40" r="2.6" fill="currentColor" /><circle cx="60" cy="40" r="2.6" fill="currentColor" />
    <path d="M47 50l3 6 3-6" />
    <path d="M33 60c4 4 8 6 17 6s13-2 17-6M38 72c3 3 7 4 12 4s9-1 12-4" opacity="0.7" />
    <path d="M14 96c20-5 52-5 74 0" />
    <path d="M38 92l-2 6M44 93v6M56 93v6M62 92l2 6" />
  </svg>
);
