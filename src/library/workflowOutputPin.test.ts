import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { Item } from '@/types'
import {
  footprintItem,
  getSourceItemId,
  getWorkflowOutputRenders,
  jobInputText,
  workflowOutputName,
  workflowOutputPin,
} from './workflowOutputPin'
import { getHubOrigin } from '@/services/apiUrlUtils'

const ndvi = { title: 'NDVI', assets: ['ndvi'], colormap_name: 'rdylgn' }

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: 'output-1',
    collection: 'col-ndvi',
    properties: {},
    assets: { ndvi: { href: 'https://x/ndvi.tif', type: 'image/tiff; application=geotiff' } },
    links: [],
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

describe('workflowOutputPin options', () => {
  const mask = { title: 'Mask', assets: ['mask'] }

  it('draws with the render asked for', () => {
    const pin = workflowOutputPin(
      makeItem(),
      { id: 'col-ndvi', renders: { ndvi, mask } },
      {
        renderId: 'mask',
      },
    )
    expect(pin.event.collectionRender.id).toBe('mask')
    expect(pin.pinId).toBe('output-1-mask')
  })

  it('uses the default render when the one asked for is unknown', () => {
    const pin = workflowOutputPin(
      makeItem(),
      { id: 'col-ndvi', renders: { ndvi } },
      {
        renderId: 'nope',
      },
    )
    expect(pin.event.collectionRender.id).toBe('ndvi')
  })

  it('gives the map item and the pinned item the job key, the render and the name', () => {
    const pin = workflowOutputPin(
      makeItem(),
      { id: 'col-ndvi', renders: { ndvi } },
      { jobId: 'job-1', name: 'NDVI · S2A_1' },
    )
    expect(pin.mapItem).toMatchObject({
      id: 'output-1',
      runOutputKey: 'job-1/output-1',
      render: { id: 'ndvi' },
      collectionName: 'NDVI · S2A_1',
      mapRender: { visible: true, opacity: 1 },
    })
    expect(pin.mapItem.collectionRef?.isJobCollection).toBe(true)
    expect(pin.mapItem.tilesUrl).toBeTruthy()
    expect(pin.event.item.runOutputKey).toBe('job-1/output-1')
  })

  it('uses the name given', () => {
    const pin = workflowOutputPin(makeItem(), { id: 'col-ndvi' }, { name: 'NDVI · S2A_1' })
    expect(pin.event.collectionName).toBe('NDVI · S2A_1')
  })
})

describe('getWorkflowOutputRenders', () => {
  it("lists the collection's renders, then the item's renders the collection does not have", () => {
    const water = { title: 'Water', assets: ['ndvi'] }
    const item = makeItem({ properties: { renders: { ndvi, water } } } as Partial<Item>)
    const renders = getWorkflowOutputRenders(item, { id: 'col-ndvi', renders: { ndvi } })
    expect(renders.map((render) => render.id)).toEqual(['ndvi', 'water'])
  })
})

describe('source items and names', () => {
  const fromSource = makeItem({
    properties: { 'eodh:source_item_id': 'S2B_7' },
  } as Partial<Item>)

  it('reads the source item ID the output records', () => {
    expect(getSourceItemId(fromSource)).toBe('S2B_7')
    expect(getSourceItemId(makeItem())).toBeUndefined()
  })

  it('names an output after the workflow and its source item, or the input given', () => {
    expect(workflowOutputName('NDVI', fromSource, 'S2A_1')).toBe('NDVI · S2B_7')
    expect(workflowOutputName('NDVI', makeItem(), 'S2A_1')).toBe('NDVI · S2A_1')
    expect(workflowOutputName('NDVI', makeItem())).toBe('NDVI')
  })

  it('gives the input text of a job', () => {
    expect(jobInputText([])).toBeUndefined()
    expect(jobInputText(['A'])).toBe('A')
    expect(jobInputText(['A', 'B', 'C'])).toBe('A and 2 more')
  })
})

describe('footprintItem', () => {
  const square = (x: number) => ({
    type: 'Polygon' as const,
    coordinates: [
      [
        [x, 0],
        [x + 1, 0],
        [x + 1, 1],
        [x, 0],
      ],
    ],
  })

  it('is undefined for no items, and the item itself for one', () => {
    const item = makeItem({ geometry: square(0) } as Partial<Item>)
    expect(footprintItem('job', [])).toBeUndefined()
    expect(footprintItem('job', [item])).toBe(item)
  })

  it('collects the footprints of several items under the given ID', () => {
    const items = [0, 2].map((x) => makeItem({ geometry: square(x) } as Partial<Item>))
    const footprint = footprintItem('job-1', items)
    expect(footprint?.id).toBe('job-1')
    expect(footprint?.geometry).toEqual({
      type: 'GeometryCollection',
      geometries: [square(0), square(2)],
    })
  })
})
