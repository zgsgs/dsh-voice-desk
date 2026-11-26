declare module '@deepseek-ai/dsh-client-ui-primitives' {
  import type { ReactElement, ReactNode } from 'react'
  export function IconMicrophoneOutlineRegular(props: { size?: number }): ReactElement
  export function Tooltip(props: {
    label: ReactNode
    side?: 'top' | 'bottom' | 'left' | 'right'
    disabled?: boolean
    children: ReactElement
  }): ReactElement
}
