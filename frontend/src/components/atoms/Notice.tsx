import type { PropsWithChildren } from 'react'

export function Notice({ children, tone = 'info' }: PropsWithChildren<{ tone?: 'info' | 'error' }>) {
  return <div className={`notice notice--${tone}`} role={tone === 'error' ? 'alert' : 'status'}>{children}</div>
}
