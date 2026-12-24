import type { SVGProps } from 'react'

export default function CrossPeriodIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" {...props}>
      <path
        d="M18 18.5H2.5V4.5h19v6M2.5 8.5h19M7 2.5v4M17 2.5v4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M13 15.5s2-3 5-3 5 3 5 3-2 3-5 3-5-3-5-3Z" strokeLinejoin="round" />
      <circle cx="18" cy="15.5" r="1.2" />
    </svg>
  )
}
