import { describe, expect, test } from 'vitest'
import { FALLBACK_RENDER, resolveTilesUrl } from './collectionRenderingConfig'
import { getPinnedItemId, refreshPinnedItems } from './pinnedItemRenders'
import type { Item, StacRender } from '@/types'

/** The render saved with pins made before a collection had renders. It had no assets. */
const PLACEHOLDER_RENDER: StacRender = { id: 'default', title: 'Default visualization', assets: [] }

const STALE_TILES_URL = 'https://titiler.example/stac/tiles/WebMercatorQuad/6/33/22@1x?id=default'

function pinned(collection: string, render: StacRender, extra: Partial<Item> = {}): Item {
  const item = {
    id: `${collection}-item`,
    collection,
    bbox: [0, 0, 1, 1],
    geometry: { type: 'Point', coordinates: [0, 0] },
    properties: {},
    assets: {},
    links: [{ rel: 'self', href: `https://stac.example/collections/${collection}/items/x` }],
    isUserCollection: false,
    render,
    tilesUrl: STALE_TILES_URL,
    ...extra,
  } as unknown as Item
  return { ...item, pinId: getPinnedItemId(item, render) }
}

describe('resolveTilesUrl', () => {
  test('gives no tiles for a render without assets', () => {
    expect(resolveTilesUrl(pinned('landsat-c2-l2', PLACEHOLDER_RENDER), PLACEHOLDER_RENDER)).toBe(
      undefined,
    )
  })
})

describe('refreshPinnedItems', () => {
  test('replaces a placeholder render saved before the collection had renders', () => {
    const [item] = refreshPinnedItems([pinned('landsat-c2-l2', PLACEHOLDER_RENDER)])
    expect(item.render?.id).toBe('preview')
    expect(item.render?.quicklook_georeference).toBe('proj')
    expect(item.pinId).toBe('landsat-c2-l2-item-preview')
    // A quicklook draws no tiles, so the stale TiTiler URL goes.
    expect(item.tilesUrl).toBe('')
  })

  test('gives the fallback render, with no tiles without a GeoTIFF, to a collection that still has no renders', () => {
    const [item] = refreshPinnedItems([pinned('not-configured', PLACEHOLDER_RENDER)])
    expect(item.render).toEqual(FALLBACK_RENDER)
    expect(item.tilesUrl).toBe('')
  })

  test('keeps a render that still exists, with its current definition', () => {
    const saved = { id: 'Color infrared', title: 'Old title', assets: ['old'] }
    const [item] = refreshPinnedItems([pinned('sentinel-2-c1-l2a', saved)])
    expect(item.render?.id).toBe('Color infrared')
    expect(item.render?.assets).not.toEqual(['old'])
    expect(item.pinId).toBe('sentinel-2-c1-l2a-item-Color infrared')
    expect(item.tilesUrl).toContain('id=Color%20infrared')
  })

  test('uses the renders of the saved collection, not only the configuration', () => {
    const own = { id: 'own', title: 'Own render', assets: ['visual'] }
    const collectionRef = {
      id: 'not-configured',
      renders: { own },
    } as unknown as Item['collectionRef']
    const [item] = refreshPinnedItems([pinned('not-configured', own, { collectionRef })])
    expect(item.render?.id).toBe('own')
  })

  test("keeps a render from the item's own renders, for a collection with none", () => {
    const ndvi = { title: 'NDVI', assets: ['ndvi'], colormap_name: 'rdylgn' }
    const saved = { id: 'ndvi', ...ndvi }
    const [item] = refreshPinnedItems([
      pinned('col_job-1', saved, {
        properties: { renders: { ndvi } },
        assets: { ndvi: { href: 'https://example.com/ndvi.tif' } },
      } as unknown as Partial<Item>),
    ])
    expect(item.render?.id).toBe('ndvi')
    expect(item.pinId).toBe('col_job-1-item-ndvi')
    expect(item.tilesUrl).toContain('colormap_name=rdylgn')
  })

  test("prefers the collection's render to an item render with the same id", () => {
    const own = { id: 'own', title: 'Collection render', assets: ['visual'] }
    const collectionRef = {
      id: 'not-configured',
      renders: { own },
    } as unknown as Item['collectionRef']
    const [item] = refreshPinnedItems([
      pinned('not-configured', own, {
        collectionRef,
        properties: { renders: { own: { title: 'Item render', assets: ['other'] } } },
      } as unknown as Partial<Item>),
    ])
    expect(item.render?.title).toBe('Collection render')
  })

  test('falls back when the saved render is in neither the collection nor the item', () => {
    const [item] = refreshPinnedItems([
      pinned('col_job-1', { id: 'gone', title: 'Gone', assets: ['x'] }),
    ])
    expect(item.render).toEqual(FALLBACK_RENDER)
  })

  test('keeps only the first of two pins that end up with the same render', () => {
    const items = refreshPinnedItems([
      pinned('landsat-c2-l2', PLACEHOLDER_RENDER),
      pinned('landsat-c2-l2', { ...PLACEHOLDER_RENDER, id: 'gone' }),
    ])
    expect(items).toHaveLength(1)
  })
})

describe('getPinnedItemId', () => {
  const render: StacRender = { id: 'ndwi', title: 'NDWI', assets: ['data'] }
  const output = (run: string) =>
    ({
      id: 'S2B_OUT',
      links: [
        {
          rel: 'self',
          href: `https://hub.example/api/catalogue/stac/catalogs/user/catalogs/ws/catalogs/processing-results/catalogs/eodh-ndwi/collections/${run}/items/S2B_OUT`,
        },
      ],
    }) as unknown as Item

  test('is the item and render for an ordinary item', () => {
    expect(getPinnedItemId(pinned('sentinel2', render), render)).toBe('sentinel2-item-ndwi')
  })

  test('tells apart outputs of two workflow runs on the same input', () => {
    expect(getPinnedItemId(output('run-1'), render)).toBe('S2B_OUT-ndwi@run-1')
    expect(getPinnedItemId(output('run-2'), render)).toBe('S2B_OUT-ndwi@run-2')
  })
})
