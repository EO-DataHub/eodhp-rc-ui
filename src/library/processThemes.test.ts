import { describe, expect, it } from 'vitest'
import type { ProcessRecord } from '@/types'
import { processThemeOf, themesOf } from './processThemes'

const withKeywords = (keywords?: string[]) => ({ properties: { keywords } }) as ProcessRecord

describe('processThemeOf', () => {
  it("takes the first theme in the record's keyword order", () => {
    expect(processThemeOf(withKeywords(['water', 'vegetation']))?.tag).toBe('water')
    expect(processThemeOf(withKeywords(['vegetation', 'water']))?.tag).toBe('vegetation')
  })

  it('skips keywords that are not themes', () => {
    expect(processThemeOf(withKeywords(['ndvi', 'vegetation']))?.tag).toBe('vegetation')
  })

  it('has no theme when no keyword is a theme', () => {
    expect(processThemeOf(withKeywords(['ndvi']))).toBeUndefined()
    expect(processThemeOf(withKeywords())).toBeUndefined()
  })
})

describe('themesOf', () => {
  it("offers each process's own theme only, in list order", () => {
    const themes = themesOf([withKeywords(['water', 'vegetation']), withKeywords(['utility'])])
    expect(themes.map(({ tag }) => tag)).toEqual(['water', 'utility'])
  })
})
