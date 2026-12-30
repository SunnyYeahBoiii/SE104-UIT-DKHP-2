'use client'

import { Printer } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'

import { ReceiptPrint, type ReceiptFormat } from '@/components/receipt/receipt-print'
import { LoadingRegion } from '@/components/skeletons/primitives'
import { ReceiptSheetSkeleton } from '@/components/skeletons/student'
import { Button, LoadError, Modal } from '@/components/ui'
import { api, ApiError } from '@/lib/auth'
import type { ReceiptDetail } from '@/lib/receipt'

/** D.4.6: the finance office reads and reprints an issued receipt; a reprint is always a copy. */
export function ReceiptDialog({ number, onClose }: { number: string; onClose: () => void }) {
  const [receipt, setReceipt] = useState<ReceiptDetail | null>(null)
  const [format, setFormat] = useState<ReceiptFormat>('a5')
  const [error, setError] = useState('')

  const load = useCallback(
    () =>
      api<ReceiptDetail>(`/finance/receipts/${encodeURIComponent(number)}`)
        .then((data) => {
          setReceipt(data)
          setError('')
        })
        .catch((cause: unknown) =>
          setError(cause instanceof ApiError ? cause.message : 'Không tải được phiếu thu.'),
        ),
    [number],
  )

  useEffect(() => {
    void load()
  }, [load])

  const print = (next: ReceiptFormat) => {
    setFormat(next)
    window.setTimeout(() => window.print(), 50)
  }

  return (
    <Modal
      testId="receipt-dialog"
      closeTestId="receipt-dialog-close"
      label={`Phiếu thu ${number}`}
      title={
        <>
          Phiếu thu <span className="font-mono">{number}</span>
        </>
      }
      onClose={onClose}
      footer={
        receipt ? (
          <>
            <Button variant="secondary" onClick={() => print('a5')}>
              <Printer size={16} /> In (A5)
            </Button>
            <Button variant="secondary" onClick={() => print('80mm')}>
              <Printer size={16} /> In (80 mm)
            </Button>
          </>
        ) : null
      }
    >
      {error ? (
        <LoadError onRetry={() => void load()}>{error}</LoadError>
      ) : receipt ? (
        <ReceiptPrint receipt={receipt} format={format} copy />
      ) : (
        <LoadingRegion label="Đang tải phiếu thu">
          <ReceiptSheetSkeleton />
        </LoadingRegion>
      )}
    </Modal>
  )
}
