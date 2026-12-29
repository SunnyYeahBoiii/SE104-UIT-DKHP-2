import type { Bm7 } from './receipt'

export type TransactionStatus = 'PENDING' | 'MATCHED' | 'UNMATCHED' | 'IGNORED'

export type TransactionSource = 'WEBHOOK' | 'RECONCILIATION'

export type BankTransactionRow = {
  id: number
  sepayId: string
  gateway: string
  accountNumber: string
  transactionDate: string
  /** When the system stored the transfer. */
  receivedAt: string
  /** RECONCILIATION: the webhook never arrived and the daily check picked the transfer up. */
  source: TransactionSource
  code: string | null
  content: string
  referenceCode: string | null
  amount: number
  status: TransactionStatus
  ignoreReason: string | null
  studentCode: string | null
  studentName: string | null
  termCode: string | null
  termName: string | null
  receiptNumber: string | null
  assignedBy: string | null
  processedAt: string | null
  suggestedStudentCodes: string[]
}

export type TransactionDetail = BankTransactionRow & {
  rawPayload: unknown
  history: {
    action: string
    actorName: string | null
    createdAt: string
    payload: unknown
  }[]
}

export type TransactionList = { items: BankTransactionRow[]; unmatchedCount: number }

export type StudentOption = { studentCode: string; fullName: string; email: string | null }

export type TermOption = { code: string; name: string }

export type DebtPreview = {
  studentCode: string
  studentName: string
  termCode: string
  termName: string
  amount: number
  before: Bm7
  after: Bm7
}

export const STATUS_LABEL: Record<TransactionStatus, string> = {
  PENDING: 'Chờ xử lý',
  MATCHED: 'Đã khớp',
  UNMATCHED: 'Chưa khớp',
  IGNORED: 'Bỏ qua',
}

export const SOURCE_LABEL: Record<TransactionSource, string> = {
  WEBHOOK: 'Webhook',
  RECONCILIATION: 'Đối soát',
}

const ACTION_LABEL: Record<string, string> = {
  BANK_TRANSACTION_ASSIGNED: 'Gán cho sinh viên',
  BANK_TRANSACTION_IGNORED: 'Bỏ qua',
}

/** Everything that happened to a transfer, oldest first: receipt, automatic result, staff actions. */
export function transactionTimeline(
  detail: TransactionDetail,
): { label: string; actorName: string | null; at: string }[] {
  const events = [
    {
      label:
        detail.source === 'WEBHOOK'
          ? 'Nhận từ webhook SePay'
          : 'Bổ sung khi đối soát với SePay (không nhận được webhook)',
      actorName: null as string | null,
      at: detail.receivedAt,
    },
  ]
  if (detail.status === 'MATCHED' && !detail.assignedBy && detail.processedAt)
    events.push({
      label: `Tự khớp cho ${detail.studentCode ?? 'sinh viên'}${detail.receiptNumber ? `, phiếu thu ${detail.receiptNumber}` : ''}`,
      actorName: null,
      at: detail.processedAt,
    })
  for (const entry of detail.history)
    events.push({
      label: ACTION_LABEL[entry.action] ?? entry.action,
      actorName: entry.actorName,
      at: entry.createdAt,
    })
  return events.sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
}

export const STATUS_CLASS: Record<TransactionStatus, string> = {
  PENDING: 'bg-brand-50 text-brand-700',
  MATCHED: 'bg-success-50 text-success-700',
  UNMATCHED: 'bg-warning-50 text-warning-700',
  IGNORED: 'bg-neutral-100 text-neutral-600',
}

/** D.4.4: codes found in the transfer content are ranked above literal search results. */
export function mergeSuggestions(
  codes: string[],
  query: string,
  options: StudentOption[],
): StudentOption[] {
  const needle = query.trim().toLowerCase()
  const matches = options.filter(
    (option) =>
      !needle ||
      option.studentCode.includes(needle) ||
      option.fullName.toLowerCase().includes(needle),
  )
  matches.sort(
    (a, b) =>
      Number(codes.includes(b.studentCode)) - Number(codes.includes(a.studentCode)) ||
      a.studentCode.localeCompare(b.studentCode),
  )
  const seen = new Set<string>()
  const result: StudentOption[] = []
  for (const option of matches) {
    if (seen.has(option.studentCode)) continue
    seen.add(option.studentCode)
    result.push(option)
    if (result.length === 8) break
  }
  return result
}
