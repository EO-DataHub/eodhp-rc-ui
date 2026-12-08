import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Collection, Item, StacRender } from '@/types'
import {
  aoi,
  item,
  itemNotebook,
  listRecord,
  ndviWorkflow,
  stubBrowserGlobals,
} from '@/test-data/runWorkflow'
import dataFinderStore from './useFinderStore'

const chosenProcess = () => dataFinderStore.getSnapshot().context.chosenProcess

const collection = { id: 'landsat_c2l2', links: [] } as unknown as Collection
const render: StacRender = { id: 'rgb', title: 'RGB', assets: [] }

beforeEach(() => {
  stubBrowserGlobals()
  dataFinderStore.send({ type: 'clearProcess' })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('dataFinderStore chosen process', () => {
  it('has no chosen process to start with', () => {
    expect(chosenProcess()).toBeUndefined()
  })

  it('sets the chosen process', () => {
    dataFinderStore.send({ type: 'chooseProcess', process: listRecord(ndviWorkflow) })
    expect(chosenProcess()?.id).toBe('ndvi')
  })

  it('replaces the chosen process with a new one', () => {
    dataFinderStore.send({ type: 'chooseProcess', process: listRecord(ndviWorkflow) })
    dataFinderStore.send({ type: 'chooseProcess', process: listRecord(itemNotebook) })
    expect(chosenProcess()?.id).toBe('ndvi_notebook')
  })

  it('clears the chosen process', () => {
    dataFinderStore.send({ type: 'chooseProcess', process: listRecord(ndviWorkflow) })
    dataFinderStore.send({ type: 'clearProcess' })
    expect(chosenProcess()).toBeUndefined()
  })

  it('keeps the chosen process when the dataset changes', () => {
    dataFinderStore.send({ type: 'chooseProcess', process: listRecord(ndviWorkflow) })
    dataFinderStore.send({ type: 'setCollection', collection })
    expect(chosenProcess()?.id).toBe('ndvi')
  })

  it('keeps the chosen process when the filters change', () => {
    dataFinderStore.send({ type: 'chooseProcess', process: listRecord(ndviWorkflow) })
    dataFinderStore.send({ type: 'queryFilterChange', queryFilter: { op: '=' } })
    dataFinderStore.send({ type: 'queryFilterChange', queryFilter: undefined })
    expect(chosenProcess()?.id).toBe('ndvi')
  })

  it('keeps the chosen process when an area is drawn or removed', () => {
    dataFinderStore.send({ type: 'chooseProcess', process: listRecord(ndviWorkflow) })
    dataFinderStore.send({ type: 'drawCreateOrUpdate', mapEvent: { features: [aoi] } })
    dataFinderStore.send({ type: 'storeAoi', aoi: undefined })
    expect(chosenProcess()?.id).toBe('ndvi')
  })

  it('keeps the chosen process when items are pinned', () => {
    dataFinderStore.send({ type: 'chooseProcess', process: listRecord(ndviWorkflow) })
    dataFinderStore.send({
      type: 'addPinnedItem',
      item,
      collectionRender: render,
      isLicenseProprietary: false,
      isUserCollection: false,
      collectionName: 'Sentinel-2 ARD',
    })
    dataFinderStore.send({ type: 'clearAllPinnedItems' })
    expect(chosenProcess()?.id).toBe('ndvi')
  })

  it('keeps the chosen process when a side panel opens and closes', () => {
    dataFinderStore.send({ type: 'chooseProcess', process: listRecord(ndviWorkflow) })
    dataFinderStore.send({ type: 'toggleIntegrationToolsPanel', item })
    dataFinderStore.send({ type: 'closeSecondaryPanel' })
    expect(chosenProcess()?.id).toBe('ndvi')
  })
})

describe('dataFinderStore run panel', () => {
  const panel = () => {
    const { isRunPanelOpen, runSource } = dataFinderStore.getSnapshot().context
    return { isRunPanelOpen, runSource }
  }

  beforeEach(() => {
    dataFinderStore.send({ type: 'hideRunPanel' })
  })

  it('opens, hides and opens again, keeping the source to use', () => {
    dataFinderStore.send({ type: 'setRunSource', source: 'pinned' })
    dataFinderStore.send({ type: 'openRunPanel' })
    expect(panel()).toEqual({ isRunPanelOpen: true, runSource: 'pinned' })

    dataFinderStore.send({ type: 'hideRunPanel' })
    expect(panel().isRunPanelOpen).toBe(false)

    dataFinderStore.send({ type: 'openRunPanel' })
    expect(panel()).toEqual({ isRunPanelOpen: true, runSource: 'pinned' })
  })

  it('keeps the chosen process when the panel is hidden', () => {
    dataFinderStore.send({ type: 'chooseProcess', process: listRecord(ndviWorkflow) })
    dataFinderStore.send({ type: 'openRunPanel' })
    dataFinderStore.send({ type: 'hideRunPanel' })
    expect(chosenProcess()?.id).toBe('ndvi')
  })
})

describe('dataFinderStore run panel events', () => {
  const context = () => dataFinderStore.getSnapshot().context

  const visitJob = {
    jobId: 'job-1',
    itemId: item.id,
    workflowId: 'ndvi',
    workflowTitle: 'NDVI',
    workspace: 'my-ws',
    startedAt: '2026-11-24T10:00:00Z',
  }

  it('runs on the item that opens the panel', () => {
    dataFinderStore.send({ type: 'setRunSource', source: 'pinned' })
    dataFinderStore.send({ type: 'openRunPanel', item })
    expect(context()).toMatchObject({ isRunPanelOpen: true, runSource: 'item', runItem: item })
  })

  it('keeps the chosen saved set', () => {
    dataFinderStore.send({ type: 'setRunSource', source: 'set' })
    dataFinderStore.send({ type: 'setRunSetId', setId: 'set-1' })
    expect(context()).toMatchObject({ runSource: 'set', runSetId: 'set-1' })
  })

  it('resets the process, source, item and jobs and puts the run panel on top in one event', () => {
    dataFinderStore.send({ type: 'chooseProcess', process: listRecord(ndviWorkflow) })
    dataFinderStore.send({ type: 'openRunPanel', item })
    dataFinderStore.send({ type: 'addVisitJobs', jobs: [visitJob] })
    dataFinderStore.send({ type: 'setSecondaryPanel', panel: 'query-filters' })
    expect(context().topPanel).toBe('secondary')

    dataFinderStore.send({ type: 'resetRunPanel' })

    expect(context()).toMatchObject({
      chosenProcess: undefined,
      isRunPanelOpen: false,
      runSource: undefined,
      runItem: undefined,
      visitJobs: [],
      topPanel: 'run',
    })
  })

  it('opens and closes the dataset list', () => {
    expect(context().isDatasetListOpen).toBe(false)
    dataFinderStore.send({ type: 'openDatasetList' })
    expect(context().isDatasetListOpen).toBe(true)
    dataFinderStore.send({ type: 'closeDatasetList' })
    expect(context().isDatasetListOpen).toBe(false)
  })
})

describe('dataFinderStore shown workflow outputs', () => {
  const context = () => dataFinderStore.getSnapshot().context
  const output = (key: string, renderId = 'rgb'): Item => ({
    ...item,
    id: key.split('/')[1],
    runOutputKey: key,
    render: { ...render, id: renderId },
    mapRender: { visible: true, opacity: 1 },
  })

  beforeEach(() => {
    dataFinderStore.send({ type: 'resetRunPanel' })
    dataFinderStore.send({ type: 'clearAllPinnedItems' })
  })

  it('shows outputs once each, and not those already pinned', () => {
    dataFinderStore.send({ type: 'pinOutputs', items: [output('job-1/a')] })
    dataFinderStore.send({
      type: 'showOutputs',
      items: [output('job-1/a'), output('job-1/b'), output('job-1/b')],
    })
    expect(context().shownOutputs.map((shown) => shown.runOutputKey)).toEqual(['job-1/b'])
    expect(context().pinnedItems.map((pin) => pin.runOutputKey)).toEqual(['job-1/a'])
  })

  it('moves a shown output to the pins with its render and map state', () => {
    dataFinderStore.send({ type: 'showOutputs', items: [output('job-1/a', 'mask')] })
    dataFinderStore.send({ type: 'changeOutputOpacity', keys: ['job-1/a'], opacity: 0.3 })
    dataFinderStore.send({ type: 'setOutputVisibility', keys: ['job-1/a'], visible: false })
    dataFinderStore.send({ type: 'setTileError', key: 'run-output:job-1/a', message: 'Broken' })

    // The render given is ignored for a shown output: it keeps the one it is drawn with
    dataFinderStore.send({ type: 'pinOutputs', items: [output('job-1/a', 'rgb')] })

    expect(context().shownOutputs).toEqual([])
    expect(context().pinnedItems).toHaveLength(1)
    expect(context().pinnedItems[0]).toMatchObject({
      runOutputKey: 'job-1/a',
      render: { id: 'mask' },
      mapRender: { visible: false, opacity: 0.3 },
    })
    expect(context().pinnedItems[0].pinId).toBeTruthy()
    expect(context().tileErrors).toEqual({})
  })

  it('replaces shown outputs keeping their map state, and leaves others alone', () => {
    dataFinderStore.send({ type: 'showOutputs', items: [output('job-1/a'), output('job-1/b')] })
    dataFinderStore.send({ type: 'changeOutputOpacity', keys: ['job-1/a'], opacity: 0.5 })
    dataFinderStore.send({ type: 'hideOutputs', keys: ['job-1/b'] })

    dataFinderStore.send({
      type: 'replaceShownOutputs',
      items: [output('job-1/a', 'mask'), output('job-1/b', 'mask')],
    })

    expect(context().shownOutputs).toHaveLength(1)
    expect(context().shownOutputs[0]).toMatchObject({
      runOutputKey: 'job-1/a',
      render: { id: 'mask' },
      mapRender: { opacity: 0.5 },
    })
  })

  it("takes over the finder's pin of the same output in the same render", () => {
    const shownOutput = output('job-1/a')
    const finderItem = { ...shownOutput, runOutputKey: undefined }
    dataFinderStore.send({
      type: 'addPinnedItem',
      item: finderItem,
      collectionRender: shownOutput.render!,
      isLicenseProprietary: false,
      isUserCollection: false,
      collectionName: 'NDVI results',
    })
    const finderPinId = context().pinnedItems[0].pinId
    dataFinderStore.send({ type: 'showOutputs', items: [shownOutput] })

    dataFinderStore.send({ type: 'pinOutputs', items: [output('job-1/a')] })

    expect(context().shownOutputs).toEqual([])
    expect(context().pinnedItems).toHaveLength(1)
    expect(context().pinnedItems[0]).toMatchObject({ pinId: finderPinId, runOutputKey: 'job-1/a' })

    dataFinderStore.send({ type: 'unpinOutputs', keys: ['job-1/a'] })
    expect(context().pinnedItems).toEqual([])
  })

  it('unpins outputs by key', () => {
    dataFinderStore.send({ type: 'pinOutputs', items: [output('job-1/a'), output('job-2/b')] })
    dataFinderStore.send({ type: 'unpinOutputs', keys: ['job-1/a'] })
    expect(context().pinnedItems.map((pin) => pin.runOutputKey)).toEqual(['job-2/b'])
  })

  it('takes shown outputs off the map when the run panel hides, and not with Clear All', () => {
    dataFinderStore.send({ type: 'showOutputs', items: [output('job-1/a')] })
    dataFinderStore.send({ type: 'setTileError', key: 'run-output:job-1/a', message: 'Broken' })
    dataFinderStore.send({ type: 'clearAllPinnedItems' })
    expect(context().shownOutputs).toHaveLength(1)
    expect(context().tileErrors).toEqual({ 'run-output:job-1/a': 'Broken' })

    dataFinderStore.send({ type: 'hideRunPanel' })
    expect(context().shownOutputs).toEqual([])
    expect(context().tileErrors).toEqual({})
  })

  it('ignores a tile error that arrives after its output left the map', () => {
    dataFinderStore.send({ type: 'pinOutputs', items: [output('job-1/a')] })
    const { pinId } = context().pinnedItems[0]
    dataFinderStore.send({ type: 'unpinOutputs', keys: ['job-1/a'] })
    dataFinderStore.send({ type: 'setTileError', key: pinId!, message: 'Broken' })
    dataFinderStore.send({ type: 'setTileError', key: 'run-output:job-2/b', message: 'Broken' })
    expect(context().tileErrors).toEqual({})
  })
})
