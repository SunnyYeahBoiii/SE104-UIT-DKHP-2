export type Role = 'STUDENT' | 'ACADEMIC_OFFICE' | 'FINANCE_OFFICE'

export type AuthUser = {
  id: number
  username: string
  fullName: string
  roles: Role[]
  activeRole: Role | null
  mustChangePassword: boolean
  expiresAt: string
  expiresIn: number
}

export const ROLE_LABELS: Record<Role, string> = {
  STUDENT: 'Sinh viên',
  ACADEMIC_OFFICE: 'Phòng Đào tạo',
  FINANCE_OFFICE: 'Phòng Tài vụ',
}

export function homeFor(role: Role | null): string {
  if (role === 'STUDENT') return '/student'
  if (role === 'ACADEMIC_OFFICE' || role === 'FINANCE_OFFICE') return '/staff'
  return '/select-role'
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly body: Record<string, unknown> = {},
  ) {
    super(message)
  }
}

export function csrfToken(): string {
  if (typeof document === 'undefined') return ''
  const entry = document.cookie.split('; ').find((part) => part.startsWith('dkhp_csrf='))
  return entry ? decodeURIComponent(entry.slice('dkhp_csrf='.length)) : ''
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const method = (init?.method ?? 'GET').toUpperCase()
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    ...(init?.headers as Record<string, string> | undefined),
  }
  if (!['GET', 'HEAD'].includes(method)) {
    const token = csrfToken()
    if (token) headers['x-csrf-token'] = token
  }
  const response = await fetch(`/api${path}`, {
    ...init,
    headers,
  })
  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>
  if (!response.ok) {
    if (typeof window !== 'undefined' && path !== '/auth/login' && path !== '/auth/logout') {
      // 409 responses are domain failures, so every surface gets the same central dialog.
      if (response.status === 409) {
        window.dispatchEvent(
          new CustomEvent('dkhp:problem', {
            detail: {
              title: 'Không thể hoàn tất thao tác',
              message: String(body.message ?? 'Thao tác không hợp lệ.'),
            },
          }),
        )
      }
      if (response.status === 401 && location.pathname !== '/login') {
        location.replace(withReturnTo('/login?reason=expired', location.pathname + location.search))
      } else if (
        response.status === 403 &&
        ['FORBIDDEN', 'ROLE_SWITCH_REQUIRED'].includes(String(body.code)) &&
        !['/staff', '/student'].includes(location.pathname)
      ) {
        location.replace('/')
      }
    }
    throw new ApiError(
      response.status,
      String(body.code ?? 'UNKNOWN'),
      String(body.message ?? 'Đã xảy ra lỗi. Vui lòng thử lại.'),
      body,
    )
  }
  if (
    typeof window !== 'undefined' &&
    !['GET', 'HEAD'].includes(method) &&
    !path.startsWith('/auth/')
  ) {
    window.dispatchEvent(
      new CustomEvent('dkhp:success', {
        detail: { message: typeof body.message === 'string' ? body.message : 'Đã lưu thay đổi.' },
      }),
    )
  }
  return body as T
}

export function withReturnTo(path: string, returnTo: string): string {
  const safe = safeReturnTo(returnTo)
  return safe
    ? `${path}${path.includes('?') ? '&' : '?'}returnTo=${encodeURIComponent(safe)}`
    : path
}

/** Only same-origin application paths may be used after authentication. */
export function safeReturnTo(value: string | null | undefined): string {
  if (!value || !value.startsWith('/') || value.startsWith('//')) return ''
  try {
    const url = new URL(value, 'http://dkhp.local')
    return url.origin === 'http://dkhp.local' ? `${url.pathname}${url.search}` : ''
  } catch {
    return ''
  }
}
