import { describe, expect, it } from 'vitest'
import { runTimeText } from './jobOutputs'

const start = '2026-11-02T14:00:00Z'
const after = (minutes: number) =>
  new Date(new Date(start).getTime() + minutes * 60_000).toISOString()

describe('runTimeText', () => {
  it.each([
    [0.4, 'took under a minute'],
    [3, 'took 3 min'],
    [59, 'took 59 min'],
    [60, 'took 1 h'],
    [65, 'took 1 h 5 min'],
    [150, 'took 2 h 30 min'],
  ])('says a job that finished after %s min %s', (minutes, text) => {
    expect(runTimeText(start, after(minutes))).toBe(text)
  })

  it('times a job that has not finished up to now', () => {
    expect(runTimeText(start, null, new Date(after(12)))).toBe('running for 12 min')
  })

  it('does not show a negative time when the clocks disagree', () => {
    expect(runTimeText(start, after(-2))).toBe('took under a minute')
  })
})
