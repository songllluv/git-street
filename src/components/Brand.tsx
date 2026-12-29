interface BrandGlyphProps {
  size?: number
}

export function BrandGlyph({ size = 36 }: BrandGlyphProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className="brand-glyph"
    >
      <path d="M24 3.5 42 14v20L24 44.5 6 34V14z" fill="#070812" stroke="#c8ff3d" strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M24 11.5 35.5 18v12L24 36.5 12.5 30V18z" fill="none" stroke="#2ee6ff" strokeWidth="1.4" strokeLinejoin="round" opacity="0.85" />
      <path d="M24 16.5 30.5 20.3v7.4L24 31.5l-6.5-3.8v-7.4z" fill="#ff2e88" />
      <circle cx="24" cy="24" r="3.1" fill="#05060d" />
      <path d="M24 3.5v8M42 14l-6.5 4M6 14l6.5 4M24 44.5v-8" stroke="#c8ff3d" strokeWidth="1.3" opacity="0.65" />
    </svg>
  )
}

export function Brand({ subtitle = '开源夜街 // GIT CITY' }: { subtitle?: string }) {
  return (
    <div className="brand">
      <BrandGlyph />
      <div className="brand-copy">
        <span className="brand-title">NEON GIT STREET</span>
        <span className="brand-sub">{subtitle}</span>
      </div>
    </div>
  )
}
