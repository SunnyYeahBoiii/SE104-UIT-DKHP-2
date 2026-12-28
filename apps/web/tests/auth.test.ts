import { describe, expect, it } from 'bun:test'

import { safeReturnTo, withReturnTo } from '@/lib/auth'

describe('safe authentication redirects', () => {
  it('keeps same-origin application paths and query strings', () => {
    expect(safeReturnTo('/student/tuition?termCode=20262')).toBe('/student/tuition?termCode=20262')
    expect(withReturnTo('/login', '/student')).toBe('/login?returnTo=%2Fstudent')
  })

  it('rejects external and protocol-relative destinations', () => {
    expect(safeReturnTo('https://evil.example')).toBe('')
    expect(safeReturnTo('//evil.example/path')).toBe('')
    expect(withReturnTo('/login', 'https://evil.example')).toBe('/login')
  })
})
