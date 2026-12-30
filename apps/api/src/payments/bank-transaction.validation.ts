import { HttpException } from '@nestjs/common'

function invalid(code: string, message: string, field: string): never {
  throw new HttpException({ code, message, field }, 400)
}

export function ignoreReasonInput(body: unknown): string {
  const reason = (body as Record<string, unknown> | null)?.reason
  if (typeof reason !== 'string' || !reason.trim())
    invalid('IGNORE_REASON_REQUIRED', 'Bỏ qua giao dịch bắt buộc phải có lý do.', 'reason')
  if (reason.length > 500)
    invalid('INVALID_IGNORE_REASON', 'Lý do bỏ qua không được quá 500 ký tự.', 'reason')
  return reason.trim()
}
