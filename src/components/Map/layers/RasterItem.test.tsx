import React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import type { Item } from '@/types'
import { RasterItemLayer } from './RasterItem'

// The map library's Source and Layer, as elements whose props the test can read
vi.mock('react-map-gl/maplibre', () => ({
  Source: ({ children, ...props }: { children?: React.ReactNode }) => (
    <div data-testid="source" data-props={JSON.stringify(props)}>
      {children}
    </div>
  ),
  Layer: (props: object) => <div data-testid="layer" data-props={JSON.stringify(props)} />,
}))
vi.mock('@/hooks/useAuthenticatedTileUrls', () => ({
  useAuthenticatedTileUrls: () => ({ registerUrl: vi.fn(), unregisterUrl: vi.fn() }),
}))
vi.mock('@/hooks/useWorkspaceToken', () => ({ useWorkspaceToken: () => ({ data: undefined }) }))

const item = (minmaxZoom?: [number, number]) =>
  ({
    id: 'S2A_OUT_1',
    collection: 'ndvi-results',
    bbox: [0, 50, 1, 51],
    properties: {},
    assets: {},
    tilesUrl: 'https://tiler.example/tiles/{z}/{x}/{y}',
    render: {
      id: 'ndvi',
      title: 'NDVI',
      assets: ['ndvi'],
      ...(minmaxZoom && { minmax_zoom: minmaxZoom }),
    },
  }) as unknown as Item

const propsOf = (element: HTMLElement) =>
  JSON.parse(element.getAttribute('data-props') ?? '{}') as Record<string, unknown>

describe('Raster item zoom range', () => {
  it("asks for tiles only in the render's zoom range, and keeps the layer shown above it", () => {
    const { getByTestId } = render(<RasterItemLayer item={item([8, 14])} />)

    expect(propsOf(getByTestId('source'))).toMatchObject({ minzoom: 8, maxzoom: 14 })
    expect(propsOf(getByTestId('layer')).minzoom).toBe(8)
    // A layer maxzoom would hide the output from zoom 14 up
    expect(propsOf(getByTestId('layer'))).not.toHaveProperty('maxzoom')
  })

  it('sets no zooms when the render has no zoom range', () => {
    const { getByTestId } = render(<RasterItemLayer item={item()} />)

    expect(propsOf(getByTestId('source'))).not.toHaveProperty('minzoom')
    expect(propsOf(getByTestId('source'))).not.toHaveProperty('maxzoom')
    expect(propsOf(getByTestId('layer'))).not.toHaveProperty('minzoom')
  })
})
