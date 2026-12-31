'use client'

import { Check, Copy, Download, Info } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import QRCode from 'qrcode'
import { useCallback, useEffect, useRef, useState } from 'react'

import { MyReceiptsSkeleton, QrSkeleton, TuitionSkeleton } from '@/components/skeletons/student'
import { CustomDropdown } from '@/components/dropdown'
import { Banner, Button, Card, LoadError, buttonClass } from '@/components/ui'
import { api, ApiError } from '@/lib/auth'
import { formatCountdown } from '@/lib/registration'
import {
  dateTime,
  groupLedger,
  money,
  signedMoney,
  tuitionStatus,
  type LedgerRow,
  type TuitionOverview,
} from '@/lib/tuition'
import { vietQrPayload } from '@/lib/vietqr'
import type { ReceiptDetail } from '@/lib/receipt'

const PAYMENT_POLL_MS = 5000

// Sits after the QR card but sticks above the mobile tab bar, so it shows while the QR is on screen
// and appearing never shifts the copy buttons.
const NOTICE_CLASS =
  'sticky bottom-[calc(5rem+env(safe-area-inset-bottom))] z-10 order-3 rounded-sm shadow-lg md:bottom-4'

function CopyField({
  label,
  value,
  onCopied,
}: {
  label: string
  value: string
  onCopied?: () => void
}) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    await navigator.clipboard?.writeText(value)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1500)
    onCopied?.()
  }
  return (
    <div className="flex min-h-14 items-center justify-between gap-3 border-b border-line py-2 last:border-0">
      <div className="min-w-0">
        <p className="text-xs text-muted">{label}</p>
        <p className="font-mono text-sm wrap-anywhere text-ink">{value}</p>
      </div>
      <button
        type="button"
        onClick={() => void copy()}
        aria-label={`Sao chép ${label}`}
        className="flex size-11 shrink-0 items-center justify-center rounded-sm text-brand-700 hover:bg-brand-50"
      >
        {copied ? <Check size={18} /> : <Copy size={18} strokeWidth={1.5} />}
      </button>
    </div>
  )
}

/** Deductions read as `−5.000 đ`, but a zero stays a plain `0 đ`. */
const minus = (amount: number) => (amount > 0 ? `−${money(amount)}` : money(amount))

function SummaryRow({
  label,
  value,
  note,
  strong = false,
}: {
  label: string
  value: string
  note?: string | null
  strong?: boolean
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2">
      <span className={strong ? 'text-sm font-semibold text-ink' : 'text-sm text-muted'}>
        {label}
        {note ? <span className="ml-1 text-xs text-muted">· {note}</span> : null}
      </span>
      <span
        className={`tabular-nums ${strong ? 'text-base font-semibold text-ink' : 'text-sm text-ink'}`}
      >
        {value}
      </span>
    </div>
  )
}

function LedgerItem({ row }: { row: LedgerRow }) {
  const positive = row.amount >= 0
  return (
    <li
      data-testid={`ledger-row-${row.id}`}
      className="relative border-l-2 border-brand-100 py-3 pl-4"
    >
      <span className="absolute top-4 -left-[5px] size-2 rounded-full bg-brand-500" />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-ink">{row.label}</p>
          {row.detail ? <p className="text-xs text-muted">{row.detail}</p> : null}
          <p className="mt-1 text-xs text-muted">{dateTime(row.date)}</p>
        </div>
        <span
          className={`shrink-0 text-sm font-semibold tabular-nums ${positive ? 'text-danger-700' : 'text-success-700'}`}
        >
          {signedMoney(row.amount)}
        </span>
      </div>
    </li>
  )
}

export function TuitionPage() {
  const [data, setData] = useState<TuitionOverview | null>(null)
  const [termCode, setTermCode] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [now, setNow] = useState(() => Date.now())
  const [receipts, setReceipts] = useState<ReceiptDetail[] | null>(null)
  const [receiptsFailed, setReceiptsFailed] = useState(false)
  const [qrFailed, setQrFailed] = useState(false)
  const [qr, setQr] = useState('')
  const [waiting, setWaiting] = useState(false)
  const [arrived, setArrived] = useState<{ amount: number; receiptNumber: string | null } | null>(
    null,
  )
  const latest = useRef(0)

  const load = useCallback(async (code?: string) => {
    const request = ++latest.current
    setLoading(true)
    try {
      const query = code ? `?termCode=${encodeURIComponent(code)}` : ''
      const next = await api<TuitionOverview>(`/tuition${query}`)
      if (request !== latest.current) return
      setData(next)
      setTermCode(next.selected?.code ?? '')
      setError('')
    } catch (cause) {
      if (request !== latest.current) return
      setError(cause instanceof ApiError ? cause.message : 'Không tải được học phí.')
    } finally {
      if (request === latest.current) setLoading(false)
    }
  }, [])

  const refresh = useCallback(
    async (code?: string) => {
      await load(code)
      setReceipts(await api<ReceiptDetail[]>('/tuition/receipts'))
    },
    [load],
  )

  useEffect(() => {
    void Promise.resolve().then(() => load())
  }, [load])

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    void api<ReceiptDetail[]>('/tuition/receipts')
      .then(setReceipts)
      .catch(() => setReceiptsFailed(true))
  }, [])

  useEffect(() => {
    const payment = data?.selected
    let active = true
    void Promise.resolve()
      .then(async () => {
        if (!payment || payment.pending || payment.preview || payment.bm7.outstandingAmount <= 0) {
          if (active) setQr('')
          return
        }
        const payload = vietQrPayload(
          payment.payment,
          payment.bm7.outstandingAmount,
          payment.paymentCode,
        )
        if (!payload) {
          if (!active) return
          setQr('')
          setQrFailed(true)
          return
        }
        // Four modules of quiet zone, so the saved image also scans on a dark background.
        const url = await QRCode.toDataURL(payload, { width: 480, margin: 4 })
        if (!active) return
        setQr(url)
        setQrFailed(false)
      })
      .catch(() => {
        if (active) setQrFailed(true)
      })
    return () => {
      active = false
    }
  }, [data])

  const startWaiting = () => {
    setArrived(null)
    setWaiting(true)
  }

  const shownCode = data?.selected?.code
  const shownPaid = data?.selected?.bm7.paidAmount ?? 0
  // Same condition as the QR card, and off while another term is being loaded.
  const payable =
    !!data?.selected &&
    shownCode === termCode &&
    !data.selected.pending &&
    !data.selected.preview &&
    data.selected.bm7.outstandingAmount > 0

  // The page cannot see a QR being scanned, so it checks for money whenever it shows a payable QR.
  // Any change to the paid amount restarts the effect, which makes it the new baseline.
  useEffect(() => {
    if (!payable || !shownCode) return
    let active = true
    const check = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const next = await api<TuitionOverview>(
          `/tuition?termCode=${encodeURIComponent(shownCode)}`,
        )
        if (!active || next.selected?.code !== shownCode) return
        const { paidAmount, outstandingAmount } = next.selected.bm7
        if (paidAmount > shownPaid) {
          const nextReceipts = await api<ReceiptDetail[]>('/tuition/receipts').catch(() => null)
          if (!active) return
          if (nextReceipts) setReceipts(nextReceipts)
          // The list is sorted by transfer time, which can tie or arrive late; the id is issue order.
          const newest = [...(nextReceipts ?? [])].sort((a, b) => b.id - a.id)[0]
          setArrived({
            amount: paidAmount - shownPaid,
            receiptNumber: newest?.number ?? null,
          })
          setWaiting(false)
        } else if (outstandingAmount <= 0) {
          setWaiting(false)
        }
        setData(next)
      } catch {
        // A failed background check keeps what is on screen; the next one tries again.
      }
    }
    const onVisible = () => void check()
    const timer = window.setInterval(() => void check(), PAYMENT_POLL_MS)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      active = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [payable, shownCode, shownPaid])

  const saveQr = () => {
    if (!qr) return
    const link = document.createElement('a')
    link.href = qr
    link.download = `QR-${data?.selected?.paymentCode ?? 'hoc-phi'}.png`
    link.click()
    startWaiting()
  }

  const selected = data?.selected
  const status = selected ? tuitionStatus(selected.bm7, selected.tuitionDeadline, now) : null
  const remaining = selected ? Date.parse(selected.tuitionDeadline) - now : 0

  if (loading && !data) return <TuitionSkeleton />
  if (error) return <LoadError onRetry={() => void load(termCode)}>{error}</LoadError>
  if (!data || !selected)
    return <Banner tone="info">Hiện chưa có khoản học phí nào để hiển thị.</Banner>

  const { bm7, preview } = selected
  const statusLabel = {
    OVERDUE: 'Quá hạn',
    OUTSTANDING: 'Còn nợ',
    SETTLED: 'Đã đóng đủ',
    CREDIT: 'Có số dư',
  }[status!]
  const statusStyle = {
    OVERDUE: 'bg-danger-50 text-danger-700 border-danger-600/30',
    OUTSTANDING: 'bg-warning-50 text-warning-700 border-warning-600/30',
    SETTLED: 'bg-success-50 text-success-700 border-success-600/30',
    CREDIT: 'bg-brand-50 text-brand-700 border-brand-600/30',
  }[status!]
  const amountStyle =
    status === 'OVERDUE'
      ? 'text-danger-700'
      : status === 'OUTSTANDING'
        ? 'text-warning-700'
        : status === 'CREDIT'
          ? 'text-brand-700'
          : 'text-success-700'

  return (
    // The ledger precedes the QR card in the DOM but follows it on mobile, so browser scroll anchoring
    // would hold the ledger still and jump the page whenever a notice appears.
    <div className="space-y-5 [overflow-anchor:none]">
      <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-ink md:text-3xl">Học phí</h1>
          <p className="mt-1 text-sm text-muted">
            {data.student.fullName} · {data.student.studentCode}
          </p>
        </div>

        <label className="block md:w-80">
          <span className="mb-1 block text-xs font-medium text-muted">Học kỳ</span>
          <CustomDropdown
            data-testid="tuition-term-select"
            value={termCode}
            onValueChange={(value) => {
              setTermCode(value)
              setWaiting(false)
              setArrived(null)
              void load(value)
            }}
          >
            {data.terms.map((term) => (
              <option key={term.code} value={term.code}>
                {term.name} · {term.code}
                {term.outstandingAmount > 0 ? ' · Còn nợ' : ''}
              </option>
            ))}
          </CustomDropdown>
        </label>
      </header>

      {selected.pending ? (
        <Banner tone="info">
          Chờ bảng phí. Bạn vẫn có thể đăng ký trong thời gian cho phép. Chưa phát sinh công nợ và
          chưa thể thanh toán.
        </Banner>
      ) : preview ? (
        <Card className="max-w-2xl space-y-3">
          <h2 className="text-lg font-semibold">Học phí dự kiến · {selected.name}</h2>
          <SummaryRow
            label={`Lý thuyết · ${preview.theory} tín chỉ × ${money(preview.theoryRate)}`}
            value={money(preview.theory * preview.theoryRate)}
          />
          <SummaryRow
            label={`Thực hành · ${preview.practice} tín chỉ × ${money(preview.practiceRate)}`}
            value={money(preview.practice * preview.practiceRate)}
          />
          <SummaryRow label="Tổng trước giảm" value={money(preview.grossAmount)} />
          <SummaryRow
            label="Giảm trừ"
            note={selected.priority?.name ?? null}
            value={minus(preview.discountAmount)}
          />
          <SummaryRow label="Dự kiến sau giảm" strong value={money(preview.netAmount)} />
          {bm7.paidAmount > 0 && (
            <SummaryRow label="Đã có trong tài khoản" value={money(bm7.paidAmount)} />
          )}
          <p className="text-sm text-muted">
            Chỉ tính các lớp còn hiệu lực. Công nợ và thanh toán sẽ mở khi phiếu được chốt sau điều
            chỉnh.
          </p>
        </Card>
      ) : (
        <>
          {status === 'OVERDUE' ? (
            <div data-testid="tuition-overdue">
              <Banner tone="danger">
                Học phí {selected.name} đã quá hạn từ {dateTime(selected.tuitionDeadline)}, còn{' '}
                {money(bm7.outstandingAmount)}. Hãy đóng ngay và liên hệ Phòng Tài vụ nếu cần hỗ
                trợ.
              </Banner>
            </div>
          ) : null}
          {status === 'SETTLED' ? (
            <div data-testid="tuition-settled">
              <Banner tone="info">
                Bạn đã đóng đủ học phí học kỳ này.
                {data.student.email ? ` Email xác nhận sẽ gửi tới ${data.student.email}.` : ''}
              </Banner>
            </div>
          ) : null}
          {status === 'CREDIT' ? (
            <div data-testid="tuition-credit">
              <Banner tone="info">
                Bạn có số dư có {money(-bm7.outstandingAmount)}. Khoản này sẽ được trừ vào học kỳ
                sau.
              </Banner>
            </div>
          ) : null}

          {/* Two columns that fill independently: what is owed on the left, how to pay on the right.
          On mobile the wrappers dissolve and `order` puts the QR right after the summary. */}
          <div className="flex flex-col gap-5 md:grid md:grid-cols-2 md:items-start lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] xl:gap-6">
            <div className="contents md:flex md:min-w-0 md:flex-col md:gap-5 xl:gap-6">
              <div data-testid="tuition-bm7" className="order-1 min-w-0">
                <Card className="space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
                    <h2 className="text-base font-semibold text-ink">
                      Tóm tắt học phí · {selected.name}
                    </h2>
                    <span
                      className={`rounded-full border px-3 py-1 text-xs font-medium ${statusStyle}`}
                    >
                      {statusLabel}
                    </span>
                  </div>
                  <SummaryRow label="Số tiền đăng ký" value={money(bm7.grossAmount)} />
                  <SummaryRow
                    label="Giảm trừ"
                    note={selected.priority ? selected.priority.name : null}
                    value={minus(bm7.discountAmount)}
                  />
                  <SummaryRow label="Số tiền phải đóng" value={money(bm7.netAmount)} strong />
                  <SummaryRow label="Đã thanh toán" value={minus(bm7.paidAmount)} />
                  <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2 border-t border-line pt-3">
                    <span className="text-sm font-semibold text-ink">Số tiền còn lại</span>
                    <strong
                      data-testid="tuition-outstanding"
                      className={`text-2xl font-semibold tabular-nums lg:text-3xl ${amountStyle}`}
                    >
                      {money(bm7.outstandingAmount)}
                    </strong>
                  </div>
                  <div
                    data-testid="tuition-deadline"
                    className="flex items-center gap-2 pt-2 text-xs text-muted"
                  >
                    <Info size={16} strokeWidth={1.5} />
                    <span>
                      Hạn đóng: {dateTime(selected.tuitionDeadline)}
                      {remaining > 0 ? ` · Còn ${formatCountdown(remaining)}` : ''}
                    </span>
                  </div>
                </Card>
              </div>

              <section data-testid="tuition-ledger" className="order-4 min-w-0">
                <h2 className="mb-2 text-base font-semibold text-ink">Sổ cái công nợ</h2>
                <Card>
                  {groupLedger(selected.ledger).map((group, index) => (
                    <div key={`${group.title ?? 'row'}-${index}`}>
                      {group.title ? (
                        <p className="pt-3 text-xs font-semibold tracking-wide text-brand-700 uppercase">
                          {group.title}
                        </p>
                      ) : null}
                      <ul className={group.title ? '' : 'pt-1'}>
                        {group.rows.map((row) => (
                          <LedgerItem key={row.id} row={row} />
                        ))}
                      </ul>
                    </div>
                  ))}
                  {selected.ledger.length === 0 ? (
                    <p className="py-4 text-sm text-muted">Học kỳ này chưa có khoản nào.</p>
                  ) : null}
                </Card>
              </section>
            </div>
            <div className="contents md:flex md:min-w-0 md:flex-col md:gap-5 xl:gap-6">
              {bm7.outstandingAmount > 0 ? (
                <div data-testid="tuition-qr-card" className="order-2 min-w-0">
                  <Card className="space-y-3">
                    <h2 className="text-base font-semibold text-ink">Cách đóng học phí</h2>
                    <div className="flex flex-col items-center gap-3">
                      {qr ? (
                        <Image
                          data-testid="tuition-qr-image"
                          src={qr}
                          alt="QR học phí"
                          width={240}
                          height={240}
                          unoptimized
                          className="aspect-square h-auto w-full max-w-60 bg-white md:max-w-48"
                        />
                      ) : qrFailed ? (
                        <p data-testid="tuition-qr-failed" className="text-sm text-muted">
                          Chưa tạo được mã QR. Hãy chuyển khoản theo thông tin bên dưới.
                        </p>
                      ) : (
                        <QrSkeleton />
                      )}
                      {qrFailed ? null : (
                        <Button variant="secondary" onClick={saveQr} data-testid="tuition-qr-save">
                          <Download size={18} strokeWidth={1.5} />
                          Lưu ảnh QR
                        </Button>
                      )}
                    </div>
                    <div className="border-t border-line pt-1">
                      <CopyField
                        label="Ngân hàng"
                        value={selected.payment.gateway}
                        onCopied={startWaiting}
                      />
                      <CopyField
                        label="Số tài khoản"
                        value={selected.payment.accountNumber}
                        onCopied={startWaiting}
                      />
                      <CopyField
                        label="Chủ tài khoản"
                        value={selected.payment.accountName}
                        onCopied={startWaiting}
                      />
                      <CopyField
                        label="Số tiền"
                        value={money(bm7.outstandingAmount)}
                        onCopied={startWaiting}
                      />
                      <CopyField
                        label="Nội dung chuyển khoản"
                        value={selected.paymentCode}
                        onCopied={startWaiting}
                      />
                    </div>
                    <p className="text-xs text-muted">
                      Giữ nguyên nội dung chuyển khoản để hệ thống tự ghi nhận. Có thể chuyển nhiều
                      lần.
                    </p>
                  </Card>
                </div>
              ) : null}
              {waiting ? (
                <div data-testid="tuition-waiting" className={NOTICE_CLASS}>
                  <Banner
                    tone="info"
                    action={
                      <details>
                        <summary className="cursor-pointer py-3 underline">
                          Tôi đã chuyển nhưng chưa thấy ghi nhận
                        </summary>
                        <p className="pt-1 text-xs">
                          Liên hệ Phòng Tài vụ, cung cấp nội dung chuyển khoản để được hỗ trợ.
                        </p>
                      </details>
                    }
                  >
                    Đang chờ tiền về… Hệ thống sẽ tự kiểm tra định kỳ.
                  </Banner>
                </div>
              ) : null}
              {arrived !== null ? (
                <div data-testid="tuition-arrived" className={NOTICE_CLASS}>
                  <Banner
                    tone="success"
                    action={
                      arrived.receiptNumber ? (
                        <Link
                          href={`/student/receipts/${encodeURIComponent(arrived.receiptNumber)}`}
                          className={buttonClass('link')}
                        >
                          Xem phiếu thu
                        </Link>
                      ) : (
                        <Button variant="link" onClick={() => void refresh(termCode)}>
                          Tải lại phiếu thu
                        </Button>
                      )
                    }
                  >
                    Đã nhận {money(arrived.amount)}.{' '}
                    {arrived.receiptNumber ? `Phiếu thu ${arrived.receiptNumber}. ` : ''}
                    {bm7.outstandingAmount <= 0 && data.student.email
                      ? `Email xác nhận sẽ gửi tới ${data.student.email}.`
                      : ''}
                  </Banner>
                </div>
              ) : null}
            </div>
          </div>
        </>
      )}
      <section data-testid="tuition-receipts" className="order-5 min-w-0">
        <h2 className="mb-2 text-base font-semibold text-ink">Phiếu thu của tôi</h2>
        <Card flush className="divide-y divide-line">
          {!receipts ? (
            receiptsFailed ? (
              <p className="px-4 py-4 text-sm text-muted">Không tải được phiếu thu.</p>
            ) : (
              <MyReceiptsSkeleton />
            )
          ) : receipts.length === 0 ? (
            <p className="px-4 py-4 text-sm text-muted">Chưa có phiếu thu nào.</p>
          ) : (
            receipts.map((receipt) => (
              <Link
                key={receipt.id}
                data-testid={`tuition-receipt-${receipt.number}`}
                href={`/student/receipts/${encodeURIComponent(receipt.number)}`}
                className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-brand-50"
              >
                <span>
                  <span className="block font-mono text-sm text-ink">{receipt.number}</span>
                  <span className="block text-xs text-muted">
                    {receipt.termName} · {dateTime(receipt.paidAt)}
                  </span>
                </span>
                <span className="font-semibold whitespace-nowrap tabular-nums">
                  {money(receipt.amount)}
                </span>
              </Link>
            ))
          )}
        </Card>
      </section>
    </div>
  )
}
