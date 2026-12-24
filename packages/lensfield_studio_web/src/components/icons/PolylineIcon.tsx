import type { SVGProps } from 'react'

export default function PolylineIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" {...props}>
      <path d="M5.2 17.1 7.8 7.9M9.8 6.4l6.4-.8M18 7.2v6.6M16.3 15l-4.6-3.2M10.1 13.3 8.4 19M6.6 20 5.1 19" />
      <circle cx="4.6" cy="18.5" r="1.6" />
      <circle cx="8.3" cy="6.4" r="1.6" />
      <circle cx="18" cy="5.6" r="1.6" />
      <circle cx="18" cy="15.4" r="1.6" />
      <circle cx="10.7" cy="11.6" r="1.6" />
      <circle cx="7.9" cy="20.5" r="1.6" />
    </svg>
  )
}
