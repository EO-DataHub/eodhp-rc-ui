export interface Catalog {
  type: string
  stac_version: string
  id: string
  title?: string
  description?: string
  links: {
    rel: string
    type: string
    href: string
    method?: string
    title?: string
  }[]
  stac_extensions: string[]
  conformsTo: string[]
}

export type RenderBand = number | string

export interface BaseStacRender {
  title: string
  assets: string[]
  rescale?: [number, number][] | number[]
  nodata?: number | string
  colormap_name?: string
  colormap?: Record<string, string>
  color_formula?: string
  resampling?: string
  expression?: string
  minmax_zoom?: [number, number]
  // Band indexes or names. The per-asset object form is not yet in a released spec version.
  bidx?: RenderBand[] | Record<string, RenderBand[]>
  tilematrixsets?: Record<string, unknown>
  // the following fields are not part of the STAC Render Extension
  variable?: string
  // titiler-xarray slicing parameters
  datetime?: string
  sel?: string | string[]
  drop_dim?: string
  tileMatrixSetId?: string
  scale?: number
  multiscale?: boolean
  reference?: boolean
  decode_times?: boolean
  consolidated?: boolean
  return_mask?: boolean
  quicklook_georeference?: string
  auth?: boolean
  // Set on the render the UI uses when a collection defines none
  isFallback?: boolean
}

// The STAC Render Extension does not define an id field, so we add it to make
// it easier to use render options in forms and other elements.
export interface StacRender extends BaseStacRender {
  id: string
  auth?: boolean
}

export interface Collection {
  type: string
  stac_version: string
  stac_extensions?: string[]
  id: string
  title?: string
  description: string
  links: {
    rel: string
    type?: string
    href: string
    method?: string
    title?: string
  }[]
  keywords?: string[]
  license: string
  providers?: {
    name: string
    roles?: string[]
    url?: string
  }[]
  extent: {
    spatial: {
      bbox: number[][]
    }
    temporal: {
      interval: (string | null)[][]
    }
  }
  summaries?: { [key: string]: string[] }
  assets?: {
    [key: string]: {
      href: string
      title?: string
      type?: string
      roles?: string[]
    }
  }
  'eodhrc:time-variable-items'?: boolean
  'eodhrc:render-key-properties'?: string[]
  renders?: {
    [key: string]: BaseStacRender
  }
  // unique key to differentiate between public collections and user collections
  isUserCollection?: boolean
  // flag to differentiate job collections from processing results
  isJobCollection?: boolean
  displayedTitle?: string
}

export type ItemCardType = 'query-item' | 'pinned-item'

export interface Item {
  type: string
  stac_version: string
  stac_extensions: string[]
  id: string
  pinId?: string
  collection: string
  bbox: [number, number, number, number]
  geometry: GeoJSON.Geometry
  properties: {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    [key: string]: any
    datetime?: string
    created?: string
    'order:status'?: string
    'order:id'?: string
    'order:date'?: string
    order_options?: {
      productBundle?: string
      endUser?: {
        country?: string | null
        endUserName?: string
      }
      licence?: string
      coordinates?: number[][][]
    }
  }
  links: {
    rel: string
    type: string
    href: string
    method?: string
  }[]
  assets: {
    thumbnail: {
      href: string
      type?: string
      roles: string[]
      size: number
      location: string
    }
    [key: string]: {
      href: string
      type?: string
      roles: string[]
      size: number
      location: string
      'eo:bands'?: {
        'eo:central_wavelength': number
        'eo:common_name': string
        description: string
        'eo: full_width_half_max': number
        name: string
      }[]
    }
  }
  tilesUrl: string | undefined
  render?: StacRender
  mapRender?: {
    visible: boolean
    opacity: number
  }
  isUserCollection?: boolean
  isLicenseProprietary?: boolean
  collectionName?: string
  collectionRef?: Collection
  /**
   * "{job id}/{item id}" for a workflow output put on the map from the run panel. It stays the same
   * whatever the render, so the run panel can find its outputs among the shown and pinned items.
   */
  runOutputKey?: string
}

export interface DownloadableAsset {
  href: string
  roles?: string[]
}

export interface CubeData {
  [key: string]: { [key: string]: string | number | string[] | number[] }
}

export interface MetadataProperties {
  label: string
  formatted: string
  value: string | number | CubeData
  spec: {
    label?: string
    explain?: string
  }
  itemOrder?: string[]
  items?: { [key: string]: { label: string; order: number } }
}

export interface MetadataItem {
  extension: string
  properties: { [key: string]: MetadataProperties }
  label?: string
}

export interface QuickFilter {
  dataCategory?: string
  resolution?: string
  provider?: string
  location?: string
  timePeriod?: string
  license?: string
  qa?: string
}

// OGC API Records – Process Catalogue (workflows/notebooks)
export interface ProcessRecord {
  id: string
  type: string
  properties: {
    type: 'workflow' | 'notebook'
    title: string
    /** One line for process lists. Records registered before it existed have none */
    summary?: string | null
    description: string | null
    keywords?: string[]
    created?: string
    updated?: string
    applicableCollections?: string[]
    contacts?: unknown[]
    inputParameters?: Record<string, InputParameterEntry>
  }
}

/** Single input parameter entry from process catalogue (e.g. for notebooks). Used for variable form UI. */
export interface InputParameterEntry {
  type?: string
  label?: string
  description?: string
  default?: unknown
  variableRef?: string // Platform variable name to resolve (e.g., "STAC_ITEM_LINK", "STAC_COLLECTION_NAME", "AOI")
  hubType?: HubType // How the Hub fills the input; resolved before variableRef
  cwlType?: string // How the workflow receives the input (workflows only)
  staging?: 'assets' | 'metadata' // How much stage-in fetches for a Directory input
  required?: boolean // False when the workflow can run without the input
}

/** How the Hub fills a catalogue input. */
export type HubType =
  | 'stac-item'
  | 'stac-items'
  | 'stac-search'
  | 'pin-set'
  | 'aoi'
  | 'bbox'
  | 'date'
  | 'date-range'

export interface ProcessDetail extends ProcessRecord {
  links?: { href: string; rel: string; type?: string; title?: string }[]
  properties: ProcessRecord['properties'] & {
    contacts?: { name: string; organization?: string; roles?: string[] }[]
    inputParameters?: Record<string, InputParameterEntry>
  }
}

export interface PaginatedProcessResponse {
  items: ProcessRecord[]
  total_items: number
  page: number
  total_pages: number
  page_size: number
}

/** Leaf row in collection `qa_documentation` asset JSON (`qa_check_results` tree). */
export interface CollectionDocumentationQALeaf {
  value: string
  links: {
    rel?: string
    type?: string
    href: string
    title?: string
  }[]
}

export interface CollectionDocumentationQAResults {
  product_information: Record<string, CollectionDocumentationQALeaf>
  metrology: Record<string, CollectionDocumentationQALeaf>
  product_generation: Record<string, CollectionDocumentationQALeaf>
  /** Link to the full QPR report (PDF) covering all categories above. */
  links?: {
    rel?: string
    type?: string
    href: string
    title?: string
  }[]
}

/** Payload fetched from collection `assets.qa_documentation` (application/json). */
export interface CollectionDocumentationQAPayload {
  qa_check_results: CollectionDocumentationQAResults
  eodh_data_collection?: string
  qa_check_name?: string
  qa_check_datetime?: string
  publisher?: string
  eodh_qa_check_version?: number
  information?: string
}

/** Radiometric table block inside one validity window payload. */
export interface CollectionRadiometricUncertaintyBlock {
  metric: string
  value: [string, string[]]
  stated_value: string[]
  links: {
    rel: string
    type: string
    href: string
    title: string
  }[]
}

/** Payload for one time window inside collection `qa_radiometric` aggregate asset. */
export interface CollectionRadiometricQAPeriodPayload {
  data_collection?: string
  data_id_field?: string
  uuid?: string
  check_name?: string
  results: {
    'data validation': {
      'radiometric uncertainty': CollectionRadiometricUncertaintyBlock
    }
  }
  result_vocab: Record<string, string>
  check_datetime?: string
  check_datetime_validity_start?: string
  check_datetime_validity_end?: string
  publisher?: string
  eodh_qa_check_version?: number
}

/** Map from validity window keys (e.g. `2017-11-01,2017-11-30`) to per-window payloads. */
export type CollectionRadiometricAggregatePayload = Record<
  string,
  CollectionRadiometricQAPeriodPayload
>

// Workflow Job Types
export interface JobLink {
  title?: string
  rel: string
  type?: string
  href: string
}

export interface WorkflowJob {
  id: string
  jobID: string
  type: 'process'
  processID: string
  // Optional client-side annotation to record which workspace a job belongs to
  workspace?: string
  created: string
  started: string
  finished: string | null
  updated: string
  // OGC API Processes job statuses: accepted is queued, dismissed is cancelled
  status: 'accepted' | 'running' | 'successful' | 'failed' | 'dismissed'
  message: string
  links: JobLink[]
}

export interface JobsApiResponse {
  jobs: WorkflowJob[]
  links: JobLink[]
  numberTotal: number
}

export interface WorkflowJobFilterState {
  selectedWorkspace: string
  selectedStatus: 'all' | 'successful' | 'failed' | 'running'
  searchText: string
}

export interface WorkflowJobDisplayData {
  id: string
  processID: string
  status: WorkflowJob['status']
  createdDate: Date
  finishedDate: Date | null
  createdFormatted: string
  finishedFormatted: string
  workspace: string
}
