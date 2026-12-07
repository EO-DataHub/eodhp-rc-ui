import '@testing-library/jest-dom/vitest'
import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'
import { expect, vi } from 'vitest'
import * as matchers from '@testing-library/jest-dom/matchers'
import 'vitest-canvas-mock'

expect.extend(matchers)

// Stub only the object URL functions, which jsdom lacks. The constructor stays real, because
// libraries such as React Router create URLs when they load.
vi.stubGlobal(
  'URL',
  Object.assign(class extends URL {}, {
    createObjectURL: vi.fn(),
    revokeObjectURL: vi.fn(),
  }),
)

// runs a clean after each test case (e.g. clearing jsdom)
afterEach(() => {
  cleanup()
})
