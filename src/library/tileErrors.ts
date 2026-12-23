const MAX_MESSAGE_LENGTH = 200

interface TileRequestError {
  status?: number
  statusText?: string
  body?: Blob
  message?: string
}

/** Reads titiler's `detail`, which is a string or a list of validation errors. */
async function readDetail(body: Blob | undefined): Promise<string | undefined> {
  if (!body) return undefined
  try {
    const { detail } = JSON.parse(await body.text()) as { detail?: unknown }
    if (typeof detail === 'string') return detail
    if (Array.isArray(detail)) {
      return detail
        .map((entry: { loc?: unknown[]; msg?: string }) =>
          [entry.loc?.at(-1), entry.msg].filter(Boolean).join(': '),
        )
        .join('; ')
    }
  } catch {
    // Not a JSON body
  }
  return undefined
}

/**
 * Returns a message for a failed tile request, or undefined when the failure needs no message.
 * Titiler answers 404 for tiles outside an item's bounds, which happens at item edges.
 */
export async function getTileErrorMessage(error: unknown): Promise<string | undefined> {
  const { status, statusText, body, message } = (error ?? {}) as TileRequestError
  if (status === undefined) return message

  const detail = await readDetail(body)
  if (status === 404 && /outside bounds/i.test(detail ?? '')) return undefined

  const text = detail ?? `${status} ${statusText ?? ''}`.trim()
  return text.length > MAX_MESSAGE_LENGTH ? `${text.slice(0, MAX_MESSAGE_LENGTH)}…` : text
}

/**
 * Decides which tile errors to show for each map source. A layer that has drawn tiles is working,
 * so a tile that fails to load after that, for example while the map moves, is not reported.
 * A tile that loads clears an error reported before it. A source added again starts afresh.
 */
export const createTileErrorTracker = ({
  report,
  clear,
}: {
  report: (sourceId: string, message: string) => void
  clear: (sourceId: string) => void
}) => {
  const drawn = new Set<string>()
  return {
    sourceAdded: (sourceId: string) => drawn.delete(sourceId),
    tileLoaded: (sourceId: string) => {
      if (drawn.has(sourceId)) return
      drawn.add(sourceId)
      clear(sourceId)
    },
    tileFailed: async (sourceId: string, error: unknown) => {
      if (drawn.has(sourceId)) return
      const message = await getTileErrorMessage(error)
      if (message && !drawn.has(sourceId)) report(sourceId, message)
    },
  }
}
