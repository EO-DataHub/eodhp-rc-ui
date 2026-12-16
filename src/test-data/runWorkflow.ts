import { vi } from 'vitest'
import type { Item, ProcessDetail, ProcessRecord } from '@/types'

export const ITEM_SELF_HREF = 'https://hub.example/api/catalogue/stac/items/S2A_20250601'

export const item = {
  id: 'S2A_20250601',
  collection: 'sentinel2_ard',
  type: 'Feature',
  properties: { datetime: '2025-06-01T11:00:00Z' },
  links: [{ rel: 'self', type: 'application/json', href: ITEM_SELF_HREF }],
  assets: {},
} as unknown as Item

/** An item the catalogue returned without a self link, so the Hub cannot send its link. */
export const itemWithoutLink = {
  ...item,
  id: 'S2A_NO_LINK',
  links: [],
} as unknown as Item

export const aoi: GeoJSON.Feature = {
  type: 'Feature',
  properties: {},
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [-1, 51],
        [0, 51],
        [0, 52],
        [-1, 52],
        [-1, 51],
      ],
    ],
  },
}

type Properties = ProcessDetail['properties']

const workflowRecord = (id: string, properties: Partial<Properties>): ProcessDetail => ({
  id,
  type: 'Feature',
  properties: {
    type: 'workflow',
    title: id,
    description: null,
    ...properties,
  },
  links: [{ rel: 'application', href: `https://github.example/${id}.cwl` }],
})

/** A workflow whose inputs carry Hub types, plus one input the user fills in. */
export const ndviWorkflow = workflowRecord('ndvi', {
  title: 'NDVI',
  summary: 'Maps vegetation health from one Sentinel-2 item.',
  description: 'Calculates NDVI for one Sentinel-2 item.',
  keywords: ['vegetation', 'ndvi'],
  applicableCollections: ['sentinel2_ard'],
  inputParameters: {
    stac_item: {
      label: 'STAC item',
      hubType: 'stac-item',
      cwlType: 'Directory',
      staging: 'assets',
    },
    aoi: {
      label: 'Area of interest',
      hubType: 'aoi',
      cwlType: 'string',
    },
    threshold: {
      label: 'Threshold',
      type: 'number',
      cwlType: 'string',
      default: 0.3,
    },
  },
})

/** A workflow record written before Hub types existed. */
export const legacyWorkflow = workflowRecord('clip', {
  title: 'Clip',
  description: 'Clips an item to an area.',
  keywords: ['utility', 'clip'],
  applicableCollections: ['sentinel2_ard'],
  inputParameters: {
    stac_item: { label: 'Item link', variableRef: 'STAC_ITEM_LINK' },
    bbox: { label: 'Bounding box', variableRef: 'AOI' },
  },
})

export const landsatWorkflow = workflowRecord('landsat-only', {
  title: 'Landsat surface temperature',
  description: 'Works on Landsat items only.',
  keywords: ['water'],
  applicableCollections: ['landsat_c2l2'],
  inputParameters: {
    stac_item: { label: 'STAC item', hubType: 'stac-item', cwlType: 'Directory' },
  },
})

export const anyDatasetWorkflow = workflowRecord('footprint', {
  title: 'Footprint',
  description: 'Works on items from any dataset.',
  inputParameters: {
    stac_item: { label: 'STAC item', hubType: 'stac-item', cwlType: 'string' },
  },
})

/** A workflow whose inputs are all filled by the Hub, one of them an area. */
export const areaWorkflow = workflowRecord('area-mask', {
  title: 'Area mask',
  description: 'Masks an item to the drawn area.',
  applicableCollections: ['sentinel2_ard'],
  inputParameters: {
    stac_item: { label: 'STAC item', hubType: 'stac-item', cwlType: 'string' },
    aoi: { label: 'Area of interest', hubType: 'aoi', cwlType: 'string', required: true },
  },
})

/** A workflow that names more than one dataset. The first is where the Data Finder opens. */
export const multiDatasetWorkflow = workflowRecord('change-detection', {
  title: 'Change detection',
  description: 'Works on Landsat or Sentinel-2 items.',
  applicableCollections: ['landsat_c2l2', 'sentinel2_ard'],
  inputParameters: {
    stac_item: { label: 'STAC item', hubType: 'stac-item', cwlType: 'string' },
  },
})

export const allWorkflows = [
  ndviWorkflow,
  legacyWorkflow,
  landsatWorkflow,
  anyDatasetWorkflow,
  areaWorkflow,
]

/** List responses from the catalogue leave out links, as the real API does. */
export const listRecord = ({ id, type, properties }: ProcessDetail): ProcessRecord => ({
  id,
  type,
  properties,
})

export const notebookRecord = (
  id: string,
  inputParameters: Properties['inputParameters'],
): ProcessDetail => ({
  id,
  type: 'Feature',
  properties: {
    type: 'notebook',
    title: id,
    description: null,
    applicableCollections: ['sentinel2_ard'],
    inputParameters,
  },
  links: [{ rel: 'application', href: `https://notebooks.example/${id}.ipynb` }],
})

/**
 * Stubs browser APIs the components use but the test runtime lacks: localStorage, where the map
 * store saves the drawn area, and ResizeObserver, which Radix controls call.
 */
export const stubBrowserGlobals = () => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn()
      unobserve = vi.fn()
      disconnect = vi.fn()
    },
  )
  const values = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
    clear: () => values.clear(),
  })
}

const withDetails = (
  record: ProcessDetail,
  title: string,
  description: string,
  keywords?: string[],
): ProcessDetail => ({
  ...record,
  properties: { ...record.properties, title, description, ...(keywords && { keywords }) },
})

/** A notebook that runs on one item, as listed in the run panel's Processes tab. */
export const itemNotebook = withDetails(
  notebookRecord('ndvi_notebook', { STAC_ITEM_LINK: { hubType: 'stac-item', type: 'text' } }),
  'NDVI notebook',
  'Explore NDVI for one item in Jupyter.',
  ['vegetation', 'ndvi'],
)

/** A notebook that runs on a saved set, so it is not offered for a single item. */
export const pinSetNotebook = withDetails(
  notebookRecord('set_stats', { PIN_SET_ID: { hubType: 'pin-set', type: 'text' } }),
  'Set statistics',
  'Summarises a saved set.',
)

export const allNotebooks = [itemNotebook, pinSetNotebook]

export const allProcesses = [...allWorkflows, multiDatasetWorkflow, ...allNotebooks]

/** Answers catalogue list requests from the fixtures, filtered by type when one is asked for. */
export const fetchProcessesFromFixtures = (params: { type?: string } = {}) =>
  Promise.resolve({
    data: {
      items: allProcesses
        .filter((record) => !params.type || record.properties.type === params.type)
        .map(listRecord),
    } as never,
    error: null,
  })

/** Answers catalogue record requests from the fixtures. Unknown ids are not found. */
export const fetchProcessByIdFromFixtures = (id: string) => {
  const record = allProcesses.find((process) => process.id === id)
  return Promise.resolve(
    record
      ? { data: record, error: null, notFound: false }
      : { data: null, error: 'Not found', notFound: true },
  )
}
