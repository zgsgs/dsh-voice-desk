import * as React from 'react'

/** Test stand-in for the harness icon module (only the mic is imported). */
export function IconMicrophoneOutlineRegular({ size = 18 }: { size?: number }): React.ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3Z" />
      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
      <path d="M12 19v3" />
    </svg>
  )
}

export function IconStopFillRegular({ size = 14 }: { size?: number }): React.ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="5" y="5" width="14" height="14" rx="2" />
    </svg>
  )
}

/** Test stand-in for the harness tooltip (renders its trigger only). */
export function Tooltip({ children }: { label: unknown; portal?: boolean; children: React.ReactElement }): React.ReactElement {
  return children
}
