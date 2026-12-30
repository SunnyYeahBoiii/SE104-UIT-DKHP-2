import { describe, expect, it } from 'bun:test'

import {
  STATUS_LABEL,
  transactionTimeline,
  type TransactionDetail,
} from '../src/lib/bank-transactions'

describe('D.4.4 giao dịch ngân hàng', () => {
  it('labels every transaction status in Vietnamese', () => {
    expect(STATUS_LABEL.UNMATCHED).toBe('Chưa khớp')
    expect(STATUS_LABEL.MATCHED).toBe('Đã khớp')
    expect(STATUS_LABEL.IGNORED).toBe('Bỏ qua')
    expect(STATUS_LABEL.PENDING).toBe('Chờ xử lý')
  })

  it('tells how a transfer arrived and was matched, oldest first', () => {
    const detail = {
      source: 'WEBHOOK',
      status: 'MATCHED',
      assignedBy: null,
      studentCode: '24520001',
      receiptNumber: 'PT-1',
      receivedAt: '2027-01-06T02:00:00.000Z',
      processedAt: '2027-01-06T02:00:05.000Z',
      history: [],
    } as unknown as TransactionDetail
    expect(transactionTimeline(detail).map((event) => event.label)).toEqual([
      'Nhận từ webhook SePay',
      'Tự khớp cho 24520001, phiếu thu PT-1',
    ])
    expect(transactionTimeline({ ...detail, source: 'RECONCILIATION' })[0]!.label).toContain(
      'đối soát',
    )
  })
})
