import { describe, expect, it } from 'vitest'
import { toLaunchValues, type WorkflowInputs } from './workflowRunInputs'

const inputs: WorkflowInputs = {
  threshold: { type: 'number', required: false, default: 0.4 },
  label: { type: 'string', required: false },
  masked: { type: 'boolean', required: false },
  period: { type: 'string', hubType: 'date-range', required: false },
}

describe('Job inputs from the run form', () => {
  it('sends the values the user set, as their types', () => {
    expect(
      toLaunchValues(inputs, {
        threshold: '0.5',
        label: 'north',
        masked: 'true',
        period: '2024-01-01/2024-01-31',
      }),
    ).toEqual({ threshold: 0.5, label: 'north', masked: true, period: '2024-01-01/2024-01-31' })
  })

  it('leaves out empty values, so the workflow uses its own defaults', () => {
    expect(toLaunchValues(inputs, { threshold: '', label: '', masked: '', period: '' })).toEqual({
      masked: false,
    })
  })

  it('leaves out a date range with one date set', () => {
    expect(toLaunchValues(inputs, { period: '2024-01-01/' })).not.toHaveProperty('period')
  })
})
