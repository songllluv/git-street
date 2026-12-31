import type { CSSProperties, ReactNode } from 'react'

export type IconName =
  | 'arrow'
  | 'arrowLeft'
  | 'close'
  | 'index'
  | 'play'
  | 'stop'
  | 'sound'
  | 'mute'
  | 'eye'
  | 'eyeOff'
  | 'reset'
  | 'github'
  | 'star'
  | 'pin'
  | 'map'
  | 'skip'
  | 'external'
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'walk'
  | 'drag'
  | 'wheel'
  | 'click'
  | 'search'

const PATHS: Record<IconName, ReactNode> = {
  arrow: (
    <>
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </>
  ),
  arrowLeft: (
    <>
      <path d="M19 12H5" />
      <path d="m11 18-6-6 6-6" />
    </>
  ),
  close: (
    <>
      <path d="M6 6l12 12" />
      <path d="M18 6 6 18" />
    </>
  ),
  index: (
    <>
      <path d="M8 6h13" />
      <path d="M8 12h13" />
      <path d="M8 18h13" />
      <path d="M3.5 6h.01" />
      <path d="M3.5 12h.01" />
      <path d="M3.5 18h.01" />
    </>
  ),
  play: <path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none" />,
  stop: <rect x="6.5" y="6.5" width="11" height="11" rx="1.5" fill="currentColor" stroke="none" />,
  sound: (
    <>
      <path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" />
      <path d="M15.5 9a4.4 4.4 0 0 1 0 6" />
      <path d="M18.2 6.4a8 8 0 0 1 0 11.2" />
    </>
  ),
  mute: (
    <>
      <path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" />
      <path d="m16 9.5 5 5" />
      <path d="m21 9.5-5 5" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="2.8" />
    </>
  ),
  eyeOff: (
    <>
      <path d="M3 3l18 18" />
      <path d="M10.6 5.7A9.7 9.7 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3 3.8" />
      <path d="M6.4 7.4A16.6 16.6 0 0 0 2.5 12s3.5 6.5 9.5 6.5c1.6 0 3-.4 4.3-1" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </>
  ),
  reset: (
    <>
      <path d="M4 4v6h6" />
      <path d="M4.6 15.5A8 8 0 1 0 6 7.2L4 10" />
    </>
  ),
  github: (
    <path
      d="M12 2.5a9.5 9.5 0 0 0-3 18.5c.5.1.7-.2.7-.5v-1.8c-2.7.6-3.3-1.2-3.3-1.2-.4-1.1-1.1-1.4-1.1-1.4-.9-.6.1-.6.1-.6 1 .1 1.5 1 1.5 1 .9 1.5 2.3 1.1 2.9.8.1-.6.3-1.1.6-1.3-2.1-.2-4.4-1.1-4.4-4.8 0-1.1.4-1.9 1-2.6-.1-.2-.4-1.2.1-2.6 0 0 .8-.3 2.7 1a9.3 9.3 0 0 1 4.9 0c1.9-1.3 2.7-1 2.7-1 .5 1.4.2 2.4.1 2.6.6.7 1 1.5 1 2.6 0 3.7-2.3 4.6-4.4 4.8.3.3.6.9.6 1.8v2.7c0 .3.2.6.7.5A9.5 9.5 0 0 0 12 2.5z"
      fill="currentColor"
      stroke="none"
    />
  ),
  star: (
    <path
      d="m12 3 2.7 5.7 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3 1.2-6.2L3 9.5l6.3-.8z"
      fill="currentColor"
      stroke="none"
    />
  ),
  pin: (
    <>
      <path d="M12 21s7-6.1 7-11.5A7 7 0 0 0 5 9.5C5 14.9 12 21 12 21z" />
      <circle cx="12" cy="9.5" r="2.4" />
    </>
  ),
  map: (
    <>
      <path d="M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6 9 4z" />
      <path d="M9 4v14" />
      <path d="M15 6v14" />
    </>
  ),
  skip: (
    <>
      <path d="M5 5.5v13l9-6.5z" fill="currentColor" stroke="none" />
      <path d="M18 5.5v13" />
    </>
  ),
  external: (
    <>
      <path d="M13.5 5H19v5.5" />
      <path d="M19 5 10.5 13.5" />
      <path d="M10 6H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4" />
    </>
  ),
  up: <path d="m6 14 6-6 6 6" />,
  down: <path d="m6 10 6 6 6-6" />,
  left: <path d="m14 6-6 6 6 6" />,
  right: <path d="m10 6 6 6-6 6" />,
  walk: (
    <>
      <circle cx="13" cy="4.5" r="1.8" />
      <path d="m9 21 2.5-6-1.8-3.2 1.2-4 3 2.2 2.6.8" />
      <path d="m11.5 15 2.4 2.4L15 21" />
      <path d="m13.4 9.8-2 4.2" />
      <path d="m8.2 11 1.8-2.2" />
    </>
  ),
  drag: (
    <>
      <path d="M8 11V6.5a1.5 1.5 0 0 1 3 0V10" />
      <path d="M11 10V5.5a1.5 1.5 0 0 1 3 0V10" />
      <path d="M14 10V7a1.5 1.5 0 0 1 3 0v6.5c0 3.6-2.2 6-5.5 6-2.6 0-4-1.2-5.3-3.5L4.5 12.6a1.5 1.5 0 0 1 2.5-1.6L8 12.5" />
    </>
  ),
  wheel: (
    <>
      <rect x="7" y="3" width="10" height="18" rx="5" />
      <path d="M12 7v3.5" />
    </>
  ),
  click: (
    <>
      <path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V10l6 1.8c1 .3 1.4 1 1.2 2l-1 4.6a2 2 0 0 1-2 1.6h-4.6a2 2 0 0 1-1.5-.7L7 15.5c-.8-.8-.3-2.1.8-2.2l1.2-.2z" />
      <path d="M5 4 3.5 2.5" />
      <path d="M3 8H1.5" />
      <path d="M9 2.5V1" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4.5 4.5" />
    </>
  ),
}

interface IconProps {
  name: IconName
  size?: number
  strokeWidth?: number
  className?: string
  style?: CSSProperties
}

export function Icon({ name, size = 18, strokeWidth = 1.8, className, style }: IconProps) {
  return (
    <svg
      className={className}
      style={style}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  )
}
