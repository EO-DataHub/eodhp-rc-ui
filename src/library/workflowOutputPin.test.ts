import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { Item } from '@/types'
import { workflowOutputPin } from './workflowOutputPin'
import { getHubOrigin } from '@/services/apiUrlUtils'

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

// setupTests.ts stubs URL for object URLs; parsing the results links needs the real one.
beforeAll(() => {
  vi.unstubAllGlobals()
})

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

  it("points the item's self link at the catalogue, not the static results file", () => {
    const item = makeItem({
      links: [
        {
          rel: 'self',
          href: 'https://sg2.ws.example/files/store/processing-results/wf/wf/run/output-1.json',
        },
        {
          rel: 'parent',
          href: 'https://sg2.ws.example/files/store/processing-results/wf/wf/run.json',
        },
      ],
    } as Partial<Item>)
    const pin = workflowOutputPin(item, {
      id: 'run',
      links: [
        {
          rel: 'self',
          href: 'https://sg2.ws.example/files/store/processing-results/wf/wf/run.json',
        },
      ],
    })
    const self = pin.event.item.links.filter((link) => link.rel === 'self')
    expect(self.map((link) => link.href)).toEqual([
      `${getHubOrigin()}/api/catalogue/stac/catalogs/user/catalogs/sg2/catalogs/processing-results/catalogs/wf/catalogs/wf/collections/run/items/output-1`,
    ])
    expect(pin.event.item.links.some((link) => link.rel === 'parent')).toBe(true)
  })

  it('keeps the self link when the results are not a processing results collection', () => {
    const item = makeItem({
      links: [{ rel: 'self', href: 'https://x/item.json' }],
    } as Partial<Item>)
    const pin = workflowOutputPin(item, { id: 'col-ndvi' })
    expect(pin.event.item.links).toEqual([{ rel: 'self', href: 'https://x/item.json' }])
  })
})
