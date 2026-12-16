import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { fetchItems } from '@/services/processCatalogueService'
import { useProcessCatalogue } from './useProcessCatalogue'

vi.mock('@/services/processCatalogueService', () => ({
  fetchItems: vi.fn(),
}))

const renderCatalogue = (url: string) => {
  vi.mocked(fetchItems).mockResolvedValue({
    data: { items: [], total_items: 0, total_pages: 1 } as never,
    error: null,
  })
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <MemoryRouter initialEntries={[url]}>{children}</MemoryRouter>
  )
  return renderHook(() => ({ catalogue: useProcessCatalogue(), location: useLocation() }), {
    wrapper,
  })
}

const lastKeywords = () => vi.mocked(fetchItems).mock.lastCall?.[0]?.keywords

afterEach(() => {
  vi.clearAllMocks()
})

describe('useProcessCatalogue theme filter', () => {
  it('reads the theme from the URL and asks the API for records with that keyword', async () => {
    const { result } = renderCatalogue('/catalogue/processes?theme=water')

    await waitFor(() => expect(lastKeywords()).toBe('water'))
    expect(result.current.catalogue.themeFilter).toBe('water')
  })

  it('ignores a theme that is not in the recommended list', async () => {
    const { result } = renderCatalogue('/catalogue/processes?theme=ndvi')

    await waitFor(() => expect(fetchItems).toHaveBeenCalled())
    expect(result.current.catalogue.themeFilter).toBeNull()
    expect(lastKeywords()).toBeUndefined()
  })

  it('puts a chosen theme in the URL, goes back to page 1, and Clear all removes it', async () => {
    const { result } = renderCatalogue('/catalogue/processes?page=3')
    await waitFor(() => expect(fetchItems).toHaveBeenCalled())

    act(() => result.current.catalogue.setThemeFilter('fire'))
    await waitFor(() => expect(lastKeywords()).toBe('fire'))
    const params = new URLSearchParams(result.current.location.search)
    expect(params.get('theme')).toBe('fire')
    expect(params.get('page')).toBe('1')
    expect(result.current.catalogue.page).toBe(1)

    act(() => result.current.catalogue.clearAllFilters())
    await waitFor(() => expect(lastKeywords()).toBeUndefined())
    expect(result.current.catalogue.themeFilter).toBeNull()
    expect(new URLSearchParams(result.current.location.search).get('theme')).toBeNull()
  })
})
