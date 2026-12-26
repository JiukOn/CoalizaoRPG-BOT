import type { SVGProps } from 'react'
import { getGlyph } from './glyphs.ts'

interface Props extends Omit<SVGProps<SVGSVGElement>, 'name'> {
  name: string
  size?: number
}

export function Glyph({ name, size = 20, color, style, ...rest }: Props) {
  const [light, shade] = getGlyph(name)
  return (
    <svg
      {...rest}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      fillRule="evenodd"
      aria-hidden="true"
      style={{ flexShrink: 0, ...(color && { color }), ...style }}
    >
      {shade && <path d={shade} opacity="0.5" />}
      <path d={light} />
    </svg>
  )
}
