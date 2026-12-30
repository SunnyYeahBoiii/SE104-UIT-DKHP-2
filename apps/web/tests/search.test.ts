import { expect, test } from 'bun:test'

import { matchesSearch } from '../src/lib/search'

test('course search ignores accents, case and word order', () => {
  const label = 'MA003 · Đại số tuyến tính'
  expect(matchesSearch(label, 'dai so')).toBe(true)
  expect(matchesSearch(label, 'tuyến ma003')).toBe(true)
  expect(matchesSearch(label, '')).toBe(true)
  expect(matchesSearch(label, 'giải tích')).toBe(false)
})
