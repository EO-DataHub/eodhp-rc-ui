import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'

let maplibreLib: Promise<typeof import('maplibre-gl')> | undefined

/**
 * maplibre-gl, loaded when the first map needs it, with its web worker URL set. Pass it to a
 * react-map-gl map as `mapLib`.
 *
 * maplibre-gl 6 finds its worker next to its own module file. Vite's dev pre-bundling moves that
 * module, and the production build can't see the worker path, so neither serves the worker and
 * every map stays blank. Importing the worker with `?url` makes Vite serve it in dev and emit it
 * in the build. Loading maplibre-gl here, not with a static import, keeps it out of the main bundle.
 */
export const loadMaplibre = () =>
  (maplibreLib ??= import('maplibre-gl').then((maplibre) => {
    maplibre.setWorkerUrl(maplibreWorkerUrl)
    return maplibre
  }))
