import type { SVGProps } from 'react'

function ProfitLineIcon({
  direction,
  ...props
}: SVGProps<SVGSVGElement> & { direction: 'long' | 'short' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" {...props}>
      <path d="M7 4h13M7 12h10M7 20h13" strokeLinecap="round" />
      <circle cx="3.5" cy="4" r="1.5" />
      <circle cx="3.5" cy="12" r="1.5" />
      <circle cx="3.5" cy="20" r="1.5" />
      {direction === 'long' ? (
        <path d="m9 17 5-3 3 1 3-5m-3 0h3v3" strokeLinecap="round" strokeLinejoin="round" />
      ) : (
        <path d="m9 7 5 3 3-1 3 5m-3 0h3v-3" strokeLinecap="round" strokeLinejoin="round" />
      )}
    </svg>
  )
}

export function LongProfitLineIcon(props: SVGProps<SVGSVGElement>) {
  return <ProfitLineIcon {...props} direction="long" />
}

export function ShortProfitLineIcon(props: SVGProps<SVGSVGElement>) {
  return <ProfitLineIcon {...props} direction="short" />
}
