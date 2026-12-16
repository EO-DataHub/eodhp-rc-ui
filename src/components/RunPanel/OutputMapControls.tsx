import React, { useMemo, useState } from 'react'
import * as turf from '@turf/turf'
import { useSelector } from '@xstate/store/react'
import { DrawingPinFilledIcon, DrawingPinIcon } from '@radix-ui/react-icons'
import { Button, Flex, Select, Text } from '@radix-ui/themes'
import type { Item } from '@/types'
import dataFinderStore from '@/pages/DataFinderPage/useFinderStore'
import { runOutputTileErrorKey } from '@/library/pinnedLayerOrder'
import { isFinderPinOf } from '@/library/pinnedItemRenders'
import {
  getWorkflowOutputRenders,
  runOutputKey,
  workflowOutputPin,
} from '@/library/workflowOutputPin'
import { OpacitySlider, TileErrorText, VisibilityButton } from '@/components/ItemCard/MapControls'

const zoomToItems = (items: Item[]) => {
  if (items.length === 0) return
  const bounds = turf.bbox(turf.featureCollection(items.map((item) => turf.feature(item.geometry))))
  dataFinderStore.send({
    type: 'zoomToItem',
    item: { ...items[0], geometry: turf.bboxPolygon(bounds).geometry },
  })
}

const sameItems = (a: Item[] | undefined, b: Item[]) =>
  !!a && a.length === b.length && a.every((item, index) => item === b[index])

interface OutputMapControlsProps {
  /** The output items to draw, each with a footprint. */
  items: Item[]
  resultsCollection: unknown
  apiOrigin?: string
  /** The job that made the outputs */
  jobId: string
  /** The name shown above an item in Pinned Items. */
  nameFor: (item: Item) => string
  /** The results are still being read. */
  isLoading?: boolean
}

/**
 * Shows workflow output items on the map from the run panel, without pinning them, and zooms to
 * them. While shown, they can be hidden, taken off, and their opacity and style changed. Pin moves
 * them to Pinned items, to order them, save them to a set or run on them; their controls are then
 * in Pinned items. A tile error is shown under the buttons.
 *
 * The outputs are found on the map by their runOutputKey, which doesn't change with the style.
 */
export const OutputMapControls: React.FC<OutputMapControlsProps> = ({
  items,
  resultsCollection,
  apiOrigin,
  jobId,
  nameFor,
  isLoading = false,
}) => {
  const [chosenRenderId, setChosenRenderId] = useState<string>()
  const renders = items.length > 0 ? getWorkflowOutputRenders(items[0], resultsCollection) : []
  const keys = new Set(items.map((item) => runOutputKey(jobId, item.id)))
  const isOurs = (item: Item) => !!item.runOutputKey && keys.has(item.runOutputKey)

  const shown = useSelector(
    dataFinderStore,
    ({ context }) => context.shownOutputs.filter(isOurs),
    sameItems,
  )
  // The outputs as pinned, with their catalogue self link, to find pins made in the finder
  const outputs = useMemo(
    () =>
      items.map((item) => workflowOutputPin(item, resultsCollection, { apiOrigin, jobId }).mapItem),
    [items, resultsCollection, apiOrigin, jobId],
  )
  const pinned = useSelector(
    dataFinderStore,
    ({ context }) =>
      context.pinnedItems.filter(
        (pin) => isOurs(pin) || outputs.some((output) => isFinderPinOf(pin, output)),
      ),
    sameItems,
  )
  // Only pins made here are unpinned here; pins made in the finder are changed there
  const ownPinned = pinned.filter(isOurs)
  const tileError = useSelector(dataFinderStore, ({ context }) =>
    [
      ...shown.map((output) => context.tileErrors[runOutputTileErrorKey(output.runOutputKey!)]),
      ...pinned.map((pin) => context.tileErrors[pin.pinId ?? '']),
    ].find(Boolean),
  )

  const renderId = shown[0]?.render?.id ?? chosenRenderId
  const mapItemsFor = (id: string | undefined) =>
    items.map(
      (item) =>
        workflowOutputPin(item, resultsCollection, {
          apiOrigin,
          renderId: id,
          name: nameFor(item),
          jobId,
        }).mapItem,
    )
  const shownKeys = shown.map((output) => output.runOutputKey!)
  const hasItems = items.length > 0
  const allOnMap = hasItems && shown.length + pinned.length === items.length
  const allPinned = hasItems && pinned.length === items.length
  const visible = shown.every((output) => output.mapRender?.visible !== false)
  const opacity = shown[0]?.mapRender?.opacity ?? 1

  const show = () => {
    dataFinderStore.send({ type: 'showOutputs', items: mapItemsFor(renderId) })
    zoomToItems(items)
  }

  const changeRender = (id: string) => {
    setChosenRenderId(id)
    if (shown.length === 0) return
    // Only the outputs that are shown, so outputs taken off the map stay off
    const shownKeySet = new Set(shownKeys)
    dataFinderStore.send({
      type: 'replaceShownOutputs',
      items: mapItemsFor(id).filter((item) => shownKeySet.has(item.runOutputKey!)),
    })
  }

  return (
    <Flex direction="column" gap="2" align="stretch">
      <Flex gap="2" align="center" wrap="wrap">
        <Button
          size="1"
          variant="soft"
          onClick={show}
          loading={isLoading}
          disabled={!isLoading && !hasItems}
        >
          {allOnMap ? 'Zoom to on map' : 'Show on map'}
        </Button>
        {shown.length > 0 && (
          <Button
            size="1"
            variant="soft"
            color="gray"
            onClick={() => dataFinderStore.send({ type: 'hideOutputs', keys: shownKeys })}
          >
            Remove from map
          </Button>
        )}
        {!allPinned && (
          <Button
            size="1"
            variant="soft"
            color="gray"
            disabled={isLoading || !hasItems}
            onClick={() =>
              dataFinderStore.send({ type: 'pinOutputs', items: mapItemsFor(renderId) })
            }
          >
            <DrawingPinIcon />
            Pin
          </Button>
        )}
        {ownPinned.length > 0 && (
          <Button
            size="1"
            variant="soft"
            color="gray"
            onClick={() =>
              dataFinderStore.send({
                type: 'unpinOutputs',
                keys: ownPinned.map((pin) => pin.runOutputKey!),
              })
            }
          >
            <DrawingPinFilledIcon />
            Unpin
          </Button>
        )}
        {renders.length > 1 && !allPinned && (
          <Select.Root
            size="1"
            value={renderId ?? mapItemsFor(undefined)[0]?.render?.id}
            onValueChange={changeRender}
          >
            <Select.Trigger variant="soft" color="gray" aria-label="Map style" />
            <Select.Content>
              {renders.map((render) => (
                <Select.Item key={render.id} value={render.id}>
                  {render.title || render.id}
                </Select.Item>
              ))}
            </Select.Content>
          </Select.Root>
        )}
      </Flex>
      {pinned.length > 0 && (
        <Text size="1" color="gray">
          {allPinned
            ? 'Pinned. Change its order, style and opacity in Pinned items.'
            : `${pinned.length} of ${items.length} pinned. Change those in Pinned items.`}
        </Text>
      )}
      {shown.length > 0 && (
        <Flex gap="3" align="end">
          <VisibilityButton
            visible={visible}
            onToggle={() =>
              dataFinderStore.send({
                type: 'setOutputVisibility',
                keys: shownKeys,
                visible: !visible,
              })
            }
          />
          <OpacitySlider
            value={opacity}
            onChange={(value) =>
              dataFinderStore.send({ type: 'changeOutputOpacity', keys: shownKeys, opacity: value })
            }
          />
        </Flex>
      )}
      <TileErrorText message={tileError} />
    </Flex>
  )
}
