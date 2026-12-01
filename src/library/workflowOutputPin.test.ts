import { describe, expect, it } from 'vitest'
import type { Item } from '@/types'
import { workflowOutputPin } from './workflowOutputPin'

const ndvi = { title: 'NDVI', assets: ['ndvi'], colormap_name: 'rdylgn' }

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'output-1',
    collection: 'col-ndvi',
    properties: {},
    assets: { ndvi: { href: 'https://x/ndvi.tif', type: 'image/tiff; application=geotiff' } },
    ...overrides,
  } as Item
}

describe('workflowOutputPin', () => {
  it('marks the results collection as a job collection', () => {
    const pin = workflowOutputPin(makeItem(), { id: 'col-ndvi', title: 'NDVI output' })
    expect(pin.event.collection.isJobCollection).toBe(true)
    expect(pin.event.collectionName).toBe('NDVI output')
    expect(pin.event.isUserCollection).toBe(false)
  })

  it("uses the collection's first render", () => {
    const pin = workflowOutputPin(makeItem(), { id: 'col-ndvi', renders: { ndvi } })
    expect(pin.event.collectionRender.id).toBe('ndvi')
    expect(pin.pinId).toBe('output-1-ndvi')
  })

  it("uses the item's first render when the collection has none", () => {
    const item = makeItem({ properties: { renders: { ndvi } } } as Partial<Item>)
    const pin = workflowOutputPin(item, { id: 'col-ndvi' })
    expect(pin.event.collectionRender.id).toBe('ndvi')
  })

  it('uses the fallback render when neither has renders', () => {
    const pin = workflowOutputPin(makeItem(), { id: 'col-ndvi' })
    expect(pin.event.collectionRender.isFallback).toBe(true)
  })

  it('takes the collection id from the item when the results have none', () => {
    const pin = workflowOutputPin(makeItem(), undefined)
    expect(pin.event.collection.id).toBe('col-ndvi')
    expect(pin.event.collectionName).toBe('col-ndvi')
  })
})
