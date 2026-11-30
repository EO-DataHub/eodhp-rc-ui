import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import type { MapInstance } from 'react-map-gl/maplibre'
import dataFinderStore from '@/pages/DataFinderPage/useFinderStore'
import { item, listRecord, ndviWorkflow, stubBrowserGlobals } from '@/test-data/runWorkflow'
import { usePermalink } from './useCopyPermalink'

const mapInstance = {
  getBounds: () => ({
    getWest: () => -1,
    getSouth: () => 51,
    getEast: () => 0,
    getNorth: () => 52,
  }),
} as unknown as MapInstance

const permalinkParams = () => {
  const { result } = renderHook(() => usePermalink('sentinel2_ard', [item]))
  const url = result.current.url!
  return new URLSearchParams(url.slice(url.indexOf('?') + 1))
}

beforeEach(() => {
  stubBrowserGlobals()
  dataFinderStore.send({ type: 'mapLoad', mapInstance })
  dataFinderStore.send({ type: 'clearProcess' })
})

afterEach(() => {
  dataFinderStore.send({ type: 'clearProcess' })
  dataFinderStore.send({ type: 'mapLoad', mapInstance: undefined })
  vi.unstubAllGlobals()
})

describe('usePermalink with a chosen process', () => {
  it('adds the chosen process to the link', () => {
    dataFinderStore.send({ type: 'chooseProcess', process: listRecord(ndviWorkflow) })
    const params = permalinkParams()
    expect(params.get('process')).toBe('ndvi')
    expect(params.get('items')).toContain(item.id)
  })

  it('leaves the process out when none is chosen', () => {
    expect(permalinkParams().has('process')).toBe(false)
  })
})
