import { afterEach, beforeEach, describe, expect, it, mock, spyOn } from 'bun:test'
import { toast } from 'sonner'

import { ApiError, api } from '@/lib/auth'
import {
  notifyApiError,
  notifySuccess,
  problemLink,
  refreshAfterWrite,
  type Problem,
} from '@/lib/notifications'

const originals = {
  fetch: globalThis.fetch,
  window: globalThis.window,
  location: globalThis.location,
}
const problems: Problem[] = []
let nextId = 0
const success = spyOn(toast, 'success')
const failure = spyOn(toast, 'error')
const dismiss = spyOn(toast, 'dismiss')

function stub(name: string, value: unknown) {
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })
}

beforeEach(() => {
  problems.length = 0
  success.mockReset().mockImplementation(() => ++nextId)
  failure.mockReset().mockImplementation(() => ++nextId)
  dismiss.mockReset().mockImplementation((id) => id ?? 0)
  stub('window', {
    dispatchEvent: (event: CustomEvent<Problem>) => problems.push(event.detail),
  })
  stub('location', {
    href: 'http://dkhp.local/staff/timetable',
    pathname: '/staff/timetable',
    search: '',
    replace: mock(),
  })
})

afterEach(() => {
  stub('fetch', originals.fetch)
  stub('window', originals.window)
  stub('location', originals.location)
})

const TITLE = 'Chưa lưu được lớp SE104.Q21'

describe('notifyApiError (ADR-0032)', () => {
  it('offers a retry for a temporary failure and opens no dialog', () => {
    const retry = mock()
    notifyApiError(new ApiError(503, 'UNKNOWN', 'Mất kết nối.'), retry, TITLE)
    expect(problems).toHaveLength(0)
    expect(failure).toHaveBeenCalledTimes(1)
    const [title, options] = failure.mock.calls[0]!
    expect(title).toBe(TITLE)
    const action = options!.action as unknown as { label: string; onClick: () => void }
    expect(action.label).toBe('Thử lại')
    action.onClick()
    expect(retry).toHaveBeenCalledTimes(1)
  })

  it('does not retry once the user has moved to another page', () => {
    const retry = mock()
    notifyApiError(new ApiError(0, 'NETWORK_ERROR', 'Mất kết nối.'), retry, TITLE)
    location.href = 'http://dkhp.local/staff'
    const action = failure.mock.calls[0]![1]!.action as unknown as { onClick: () => void }
    action.onClick()
    expect(retry).not.toHaveBeenCalled()
  })

  it('shows a 500 without a retry button', () => {
    notifyApiError(new ApiError(500, 'INTERNAL', 'x', { requestId: 'abcdef1234' }), mock(), TITLE)
    const options = failure.mock.calls[0]![1]!
    expect(options.action).toBeUndefined()
    expect(options.description).toContain('Mã hỗ trợ: abcdef12')
    expect(problems).toHaveLength(0)
  })

  it('opens a dialog for a business rule', () => {
    notifyApiError(new ApiError(409, 'SECTION_IN_USE', 'Lớp đã có người học.'), mock(), TITLE)
    expect(problems).toEqual([{ title: TITLE, message: 'Lớp đã có người học.', link: undefined }])
    expect(failure).not.toHaveBeenCalled()
  })

  it('returns an input error to the form only when asked to', () => {
    const error = new ApiError(400, 'BAD_REQUEST', 'Mã lớp không hợp lệ.')
    expect(notifyApiError(error, mock(), TITLE, true)).toBe('Mã lớp không hợp lệ.')
    expect(problems).toHaveLength(0)
    expect(notifyApiError(error, mock(), TITLE)).toBe('')
    expect(problems).toHaveLength(1)
  })

  it('stays silent when api() is already redirecting', () => {
    notifyApiError(new ApiError(401, 'SESSION_EXPIRED', 'Hết phiên.'), mock(), TITLE)
    expect(problems).toHaveLength(0)
    expect(failure).not.toHaveBeenCalled()
  })
})

describe('success and refresh', () => {
  it('clears the older failure toast when the work succeeds', () => {
    notifyApiError(new ApiError(503, 'UNKNOWN', 'Mất kết nối.'), mock(), TITLE)
    const failedId = failure.mock.results[0]!.value
    notifySuccess('Đã lưu lớp SE104.Q21.')
    expect(dismiss).toHaveBeenCalledWith(failedId)
    expect(success).toHaveBeenCalledWith('Đã lưu lớp SE104.Q21.')
  })

  it('never reports a failed reload as a failed write', async () => {
    await refreshAfterWrite(() => Promise.reject(new ApiError(0, 'NETWORK_ERROR', 'Mất kết nối.')))
    expect(failure.mock.calls[0]![0]).toBe('Đã lưu nhưng chưa tải lại được dữ liệu mới')
  })
})

describe('problemLink', () => {
  it('leads to the term page unless the user is already there', () => {
    const error = new ApiError(409, 'PHASE_LOCKED', 'Học kỳ đã khoá.')
    expect(problemLink(error, '/staff/timetable')?.href).toBe('/staff/terms')
    expect(problemLink(error, '/staff/terms')).toBeUndefined()
  })
})

describe('api()', () => {
  it('turns a lost connection into a Vietnamese message and shows nothing itself', async () => {
    stub('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
    const error = (await api('/academics/terms').catch((cause: unknown) => cause)) as ApiError
    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(0)
    expect(error.message).not.toContain('fetch')
    expect(failure).not.toHaveBeenCalled()
  })

  it('sends an expired session to login with the way back', async () => {
    stub('fetch', () =>
      Promise.resolve(Response.json({ code: 'SESSION_EXPIRED', message: 'x' }, { status: 401 })),
    )
    await api('/academics/terms').catch(() => undefined)
    expect(location.replace).toHaveBeenCalledWith(
      '/login?reason=expired&returnTo=%2Fstaff%2Ftimetable',
    )
  })
})
