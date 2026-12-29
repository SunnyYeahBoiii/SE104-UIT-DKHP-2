'use client'

import { useState } from 'react'
import { Banner, Button, Card, Field, Input, Modal, fieldClass } from '@/components/ui'
import { api, ApiError } from '@/lib/auth'
import { formatVn, isoFromVnInput, vnInputValue, type TermView } from '@/lib/terms'

type Issue = { row: number; message: string }
type Preview = {
  count: number
  added: string[]
  removed: string[]
  deadline: string
  fallback: string
  token: string
}

function downloadErrors(errors: Issue[]) {
  const lines = [
    'Dòng,Nguyên nhân',
    ...errors.map((e) => `${e.row || 'Tệp'},"${e.message.replaceAll('"', '""')}"`),
  ]
  const href = URL.createObjectURL(
    new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }),
  )
  const link = document.createElement('a')
  link.href = href
  link.download = 'loi-gia-han.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(href), 1000)
}

export function ExtensionPanel({
  term,
  reload,
  unsaved,
}: {
  term: TermView
  reload: () => Promise<unknown>
  unsaved: boolean
}) {
  const [dates, setDates] = useState(() => term.extensions.map((r) => vnInputValue(r.deadline)))
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<Issue[]>([])
  const [preview, setPreview] = useState<Preview | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const endpoint = `/academics/terms/${term.code}/extensions`
  const common = term.milestones.tuitionDeadline
  const preparing = term.phase === 'PREPARATION'
  const current = term.extensions.filter((r) => r.opened).at(-1)
  const next = term.extensions.find((r) => !r.opened)
  const active = !preparing && term.phase !== 'CLOSED' && term.deadlinesConfirmed
  async function run(action: () => Promise<string | void>) {
    setBusy(true)
    setNotice(null)
    try {
      const message = await action()
      if (message) {
        setFile(null)
        await reload()
        setNotice({ text: message, error: false })
      }
    } catch (e) {
      setPreview(null)
      if (e instanceof ApiError && Array.isArray(e.body.errors)) setErrors(e.body.errors as Issue[])
      else setNotice({ error: true, text: e instanceof Error ? e.message : 'Vui lòng thử lại.' })
    } finally {
      setBusy(false)
    }
  }
  function configure() {
    void run(async () => {
      await api(endpoint, {
        method: 'PUT',
        body: JSON.stringify({ tuitionDeadline: common, deadlines: dates.map(isoFromVnInput) }),
      })
      return `Đã chốt hạn chung và ${dates.length} đợt gia hạn.`
    })
  }
  function open() {
    if (!next) return
    setConfirmOpen(false)
    void run(async () => {
      await api(`${endpoint}/${next.roundNo}/open`, { method: 'POST' })
      return `Đã mở đợt ${next.roundNo}. Chọn tệp Excel để nhập danh sách.`
    })
  }
  function upload(token?: string) {
    if (!current || !file) return
    void run(async () => {
      const body = new FormData()
      body.set('file', file)
      if (token) body.set('confirmation', token)
      const url = `${endpoint}/${current.roundNo}/upload`
      if (!token) {
        setPreview(await api<Preview>(url, { method: 'POST', body }))
        return
      }
      const result = await api<{ count: number }>(url, { method: 'POST', body })
      setPreview(null)
      return `Đã áp dụng hạn đợt ${current.roundNo} cho ${result.count} sinh viên.`
    })
  }
  return (
    <Card>
      <div className="space-y-4">
        <div>
          <h2 className="text-base font-semibold text-ink md:text-lg">Gia hạn học phí</h2>
          <p className="mt-1 text-sm text-muted">
            Hạn chung <strong>{formatVn(common)}</strong> ·{' '}
            {term.deadlinesConfirmed
              ? `Đã chốt ${term.extensions.length} đợt`
              : 'Chưa chốt thời hạn'}
          </p>
        </div>
        {notice && <Banner tone={notice.error ? 'danger' : 'info'}>{notice.text}</Banner>}
        {preparing ? (
          <>
            <p className="text-sm text-muted">
              Chốt cả khi chọn 0 đợt. Từ khi mở đăng ký, số đợt và các hạn sẽ được khóa.
            </p>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Field label="Số đợt gia hạn">
                <select
                  aria-label="Số đợt gia hạn"
                  className={fieldClass}
                  value={dates.length}
                  disabled={busy}
                  onChange={(e) =>
                    setDates(
                      Array.from({ length: Number(e.target.value) }, (_, i) => dates[i] ?? ''),
                    )
                  }
                >
                  {[0, 1, 2, 3].map((n) => (
                    <option key={n} value={n}>
                      {n} đợt
                    </option>
                  ))}
                </select>
              </Field>
              {dates.map((value, i) => (
                <Field key={i} label={`Hạn đợt ${i + 1}`}>
                  <Input
                    type="datetime-local"
                    aria-label={`Hạn đợt ${i + 1}`}
                    value={value}
                    disabled={busy}
                    onChange={(e) =>
                      setDates(dates.map((d, index) => (index === i ? e.target.value : d)))
                    }
                  />
                </Field>
              ))}
            </div>
            {unsaved && <Banner tone="warning">Lưu mốc thời gian trước khi chốt hạn.</Banner>}
            <Button loading={busy} disabled={unsaved || dates.includes('')} onClick={configure}>
              Chốt hạn học phí
            </Button>
          </>
        ) : (
          <>
            {term.extensions.length === 0 ? (
              <p className="text-sm text-muted">Học kỳ này chỉ áp dụng hạn chung.</p>
            ) : (
              <ol className="divide-y divide-line rounded-md border border-line">
                {term.extensions.map((r) => (
                  <li
                    key={r.roundNo}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-3 text-sm"
                  >
                    <strong>
                      Đợt {r.roundNo} · {formatVn(r.deadline)}
                    </strong>
                    <span>
                      {r.opened
                        ? `${r.count} sinh viên · ${active && r === current ? 'Đang mở' : 'Đã khóa'}`
                        : 'Chưa mở'}
                    </span>
                  </li>
                ))}
              </ol>
            )}
            {active && current && (
              <div className="space-y-2">
                <p className="text-sm font-medium">Nhập danh sách đợt {current.roundNo}</p>
                <p className="text-xs text-muted">
                  Tệp .xlsx tối đa 2 MB, một trang tính, cột MSSV ở dòng đầu, tối đa 10.000 sinh
                  viên. Nhập lại sẽ thay thế toàn bộ danh sách đợt này.
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    key={current.roundNo + '-' + current.revision}
                    className="max-w-full text-sm file:mr-2 file:rounded-sm file:bg-neutral-100 file:p-2"
                    aria-label="Tệp Excel gia hạn"
                    type="file"
                    accept=".xlsx"
                    disabled={busy}
                    onChange={(e) => {
                      setFile(e.target.files?.[0] ?? null)
                    }}
                  />
                  <Button variant="secondary" disabled={!file || busy} onClick={() => upload()}>
                    Xem trước danh sách
                  </Button>
                </div>
              </div>
            )}
            {active && next && (
              <Button disabled={busy || current?.count === 0} onClick={() => setConfirmOpen(true)}>
                Mở đợt tiếp theo
              </Button>
            )}
          </>
        )}
      </div>
      {confirmOpen && next && (
        <Modal
          title="Xác nhận mở đợt tiếp theo"
          label={`Mở đợt ${next.roundNo}`}
          onClose={() => setConfirmOpen(false)}
          footer={<Button onClick={open}>Xác nhận mở đợt</Button>}
        >
          Hạn mới là {formatVn(next.deadline)}.{' '}
          {current ? 'Danh sách đợt trước sẽ bị khóa ngay.' : ''}
        </Modal>
      )}
      {errors.length > 0 && (
        <Modal
          title="Tệp gia hạn có lỗi"
          label="Tệp gia hạn có lỗi"
          onClose={() => setErrors([])}
          footer={<Button onClick={() => downloadErrors(errors)}>Tải báo cáo lỗi</Button>}
        >
          <p>Không áp dụng thay đổi nào. Sửa các lỗi sau rồi nhập lại.</p>
          <ul className="mt-3 space-y-2">
            {errors.map((e) => (
              <li key={e.row}>
                {e.row ? `Dòng ${e.row}` : 'Tệp'} — {e.message}
              </li>
            ))}
          </ul>
        </Modal>
      )}
      {preview && (
        <Modal
          title="Xác nhận danh sách gia hạn"
          label={`Xem trước đợt ${current?.roundNo}`}
          onClose={busy ? undefined : () => setPreview(null)}
          footer={
            <Button loading={busy} onClick={() => upload(preview.token)}>
              Xác nhận áp dụng
            </Button>
          }
        >
          <p>
            Danh sách sau khi thay thế có <strong>{preview.count} sinh viên</strong>, hạn đóng{' '}
            {formatVn(preview.deadline)}.
          </p>
          <h3 className="mt-4 font-semibold">
            Thêm ({preview.added.length}) · {formatVn(preview.deadline)}
          </h3>
          <p>{preview.added.join(', ') || 'Không có'}</p>
          <h3 className="mt-4 font-semibold">
            Loại ({preview.removed.length}) · Trở về hạn {formatVn(preview.fallback)}
          </h3>
          <p>{preview.removed.join(', ') || 'Không có'}</p>
        </Modal>
      )}
    </Card>
  )
}
