import { useEffect } from 'react'
import { Layer, useMap } from 'react-map-gl/maplibre'
import { useSelector } from '@xstate/store/react'
import dataFinderStore from '@/pages/DataFinderPage/useFinderStore'
import {
  getPinnedLayerMoves,
  PINNED_LAYERS_ANCHOR_ID,
  RUN_OUTPUTS_ANCHOR_ID,
  runOutputLayerId,
  runOutputSourceId,
} from '@/library/pinnedLayerOrder'
import { ItemLayer } from './ItemLayer'

/** The workflow outputs shown from the run panel, drawn below the pinned items. */
const RunOutputsLayer = () => {
  const shownOutputs = useSelector(dataFinderStore, (state) => state.context.shownOutputs)
  const { current: mapRef } = useMap()

  // As for pinned items, MapLibre draws layers in the order they were added, so restack them under
  // their anchor, and keep the anchor under the pinned items' anchor
  useEffect(() => {
    const map = mapRef?.getMap()
    if (!map) return

    const desiredIds = shownOutputs.map((output) => runOutputLayerId(output.runOutputKey ?? ''))
    const restack = () => {
      if (!map.style) return
      const order = map.getLayersOrder()
      const anchorIndex = order.indexOf(RUN_OUTPUTS_ANCHOR_ID)
      const pinnedAnchorIndex = order.indexOf(PINNED_LAYERS_ANCHOR_ID)
      if (anchorIndex !== -1 && pinnedAnchorIndex !== -1 && anchorIndex > pinnedAnchorIndex) {
        map.moveLayer(RUN_OUTPUTS_ANCHOR_ID, PINNED_LAYERS_ANCHOR_ID)
      }
      for (const [layerId, beforeId] of getPinnedLayerMoves(
        map.getLayersOrder(),
        desiredIds,
        RUN_OUTPUTS_ANCHOR_ID,
      )) {
        map.moveLayer(layerId, beforeId)
      }
    }

    restack()
    map.on('styledata', restack)
    return () => {
      map.off('styledata', restack)
    }
  }, [mapRef, shownOutputs])

  return (
    <>
      {/* Rendered before the pinned items in Map.tsx, so it's added below them */}
      <Layer id={RUN_OUTPUTS_ANCHOR_ID} type="background" layout={{ visibility: 'none' }} />
      {shownOutputs.map((output) => (
        <ItemLayer
          key={output.runOutputKey}
          item={output}
          layerId={runOutputLayerId(output.runOutputKey ?? '')}
          sourceId={runOutputSourceId(output.runOutputKey ?? '')}
        />
      ))}
    </>
  )
}

export default RunOutputsLayer
