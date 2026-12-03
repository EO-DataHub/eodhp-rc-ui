import React, { useState } from 'react'
import * as turf from '@turf/turf'
import { useSelector } from '@xstate/store/react'
import { Button, Flex, Select, Slider, Text } from '@radix-ui/themes'
import type { Item } from '@/types'
import dataFinderStore from '@/pages/DataFinderPage/useFinderStore'
import { getPinnedItemId } from '@/library/pinnedItemRenders'
import { getWorkflowOutputRenders, workflowOutputPin } from '@/library/workflowOutputPin'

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
  /** The name shown above an item in Pinned Items. */
  nameFor: (item: Item) => string
  /** The results are still being read. */
  isLoading?: boolean
}

/**
 * Puts workflow output items on the map and zooms to them, or zooms to them if they are on the
 * map already. Once they are on the map, they can be taken off, and their opacity changed. The
 * style is chosen from the outputs' renders, and changing it redraws them. A tile error is shown
 * under the buttons.
 */
export const OutputMapControls: React.FC<OutputMapControlsProps> = ({
  items,
  resultsCollection,
  apiOrigin,
  nameFor,
  isLoading = false,
}) => {
  const [chosenRenderId, setChosenRenderId] = useState<string>()
  const renders = items.length > 0 ? getWorkflowOutputRenders(items[0], resultsCollection) : []
  // Every pin ID the items can have, one per render, to find them on the map in any style
  const possiblePinIds = new Set(
    items.flatMap((item) => [
      workflowOutputPin(item, resultsCollection, { apiOrigin }).pinId,
      ...renders.map((render) => getPinnedItemId(item, render)),
    ]),
  )
  const onMap = useSelector(
    dataFinderStore,
    ({ context }) => context.pinnedItems.filter((pinned) => possiblePinIds.has(pinned.pinId ?? '')),
    sameItems,
  )
  const tileError = useSelector(dataFinderStore, ({ context }) =>
    onMap.map((pinned) => context.tileErrors[pinned.pinId ?? '']).find(Boolean),
  )
  const renderId = onMap[0]?.render?.id ?? chosenRenderId
  const pinsFor = (id: string | undefined) =>
    items.map((item) =>
      workflowOutputPin(item, resultsCollection, { apiOrigin, renderId: id, name: nameFor(item) }),
    )
  const pins = pinsFor(renderId)
  const allOnMap = items.length > 0 && onMap.length === items.length
  const opacity = onMap[0]?.mapRender?.opacity ?? 1

  const addMissing = (toAdd: ReturnType<typeof pinsFor>) => {
    const pinned = new Set(
      dataFinderStore.getSnapshot().context.pinnedItems.map((item) => item.pinId),
    )
    for (const pin of toAdd) {
      if (!pinned.has(pin.pinId)) dataFinderStore.send(pin.event)
    }
  }

  const show = () => {
    addMissing(pins)
    zoomToItems(items)
  }

  const remove = () => {
    for (const pinned of onMap) dataFinderStore.send({ type: 'removePinnedItem', item: pinned })
  }

  const changeOpacity = (value: number) => {
    for (const pinned of onMap) {
      dataFinderStore.send({ type: 'changeItemOpacity', item: pinned, opacity: value })
    }
  }

  const changeRender = (id: string) => {
    setChosenRenderId(id)
    if (onMap.length === 0) return
    const previousOpacity = onMap[0].mapRender?.opacity
    remove()
    const newPins = pinsFor(id)
    addMissing(newPins)
    if (previousOpacity === undefined) return
    const newIds = new Set(newPins.map((pin) => pin.pinId))
    for (const pinned of dataFinderStore.getSnapshot().context.pinnedItems) {
      if (newIds.has(pinned.pinId ?? '')) {
        dataFinderStore.send({ type: 'changeItemOpacity', item: pinned, opacity: previousOpacity })
      }
    }
  }

  return (
    <Flex direction="column" gap="2" align="stretch">
      <Flex gap="2" align="center" wrap="wrap">
        <Button
          size="1"
          variant="soft"
          onClick={show}
          loading={isLoading}
          disabled={!isLoading && items.length === 0}
        >
          {allOnMap ? 'Zoom to on map' : 'Show on map'}
        </Button>
        {onMap.length > 0 && (
          <Button size="1" variant="soft" color="gray" onClick={remove}>
            Remove from map
          </Button>
        )}
        {renders.length > 1 && (
          <Select.Root
            size="1"
            value={renderId ?? pins[0]?.event.collectionRender.id}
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
      {onMap.length > 0 && (
        <Flex direction="column" gap="1" role="group" aria-label="Opacity">
          <Text size="1" color="gray" aria-hidden>
            Opacity
          </Text>
          <Slider
            size="1"
            min={0}
            max={1}
            step={0.1}
            value={[opacity]}
            onValueChange={(value) => changeOpacity(value[0])}
          />
        </Flex>
      )}
      {tileError && (
        <Text size="1" color="red">
          Map tiles failed to load: {tileError}
        </Text>
      )}
    </Flex>
  )
}
