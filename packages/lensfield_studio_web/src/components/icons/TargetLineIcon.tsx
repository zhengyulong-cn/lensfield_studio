import type { SVGProps } from 'react'

export default function TargetLineIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" {...props}>
      <path d="M6 3h15M6 9h15M6 15h15M6 21h15" strokeLinecap="round" />
      <circle cx="3" cy="15" r="1.5" />
      <circle cx="3" cy="21" r="1.5" />
      <path d="M3 18v-1.5M3 12V4" strokeDasharray="1 2" />
    </svg>
  )
}
