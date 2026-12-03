import { describe, expect, it } from 'vitest'
import { formatArea } from './geoUtils'

describe('formatArea', () => {
  it.each([
    [0.004, '0.00 km²'],
    [0.45, '0.45 km²'],
    [0.999, '1.00 km²'],
    [1, '1 km²'],
    [3.4, '3 km²'],
    [3.5, '4 km²'],
    [1234.4, '1234 km²'],
  ])('shows %s km² as %s', (squareKm, text) => {
    expect(formatArea(squareKm)).toBe(text)
  })
})
