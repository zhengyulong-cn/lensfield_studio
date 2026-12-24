import type { SVGProps } from 'react'

export default function FibonacciIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" {...props}>
      <rect x="4.5" y="3.5" width="3" height="5" rx="1.4" />
      <path d="M9.5 4h10M9.5 8h10M4.5 12h15M4.5 15.5h15M4.5 19h15" strokeLinecap="round" />
    </svg>
  )
}
