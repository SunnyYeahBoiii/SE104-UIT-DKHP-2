'use client'

import { useEffect, useState } from 'react'

import { Line, SkeletonRows } from '@/components/skeletons/primitives'
import { ROSTER_COLUMNS } from '@/components/skeletons/staff'
import { Banner, buttonClass, Card, LoadError, PageHeader } from '@/components/ui'
import { api } from '@/lib/auth'
import type { RosterResponse } from '@/lib/monitor'

const TH = 'px-3 py-2 text-left text-xs font-semibold tracking-wide text-muted uppercase'
const TD = 'px-3 py-2 text-sm text-ink'

/** C.4.7 / BB01: the class roster with cancelled rows hidden until asked for. */
export function ClassRoster({ termCode, sectionCode }: { termCode: string; sectionCode: string }) {
  const [roster, setRoster] = useState<RosterResponse | null>(null)
  const [includeCancelled, setIncludeCancelled] = useState(false)
  const [error, setError] = useState(
    termCode ? '' : 'Đường dẫn thiếu mã học kỳ. Hãy mở lớp từ trang Theo dõi đăng ký.',
  )

  useEffect(() => {
    if (!termCode) return
    let alive = true
    const query = includeCancelled ? '?includeCancelled=true' : ''
    void api<RosterResponse>(`/monitor/${termCode}/roster/${sectionCode}${query}`)
      .then((response) => {
        if (alive) {
          setRoster(response)
          setError('')
        }
      })
      .catch((cause: Error) => {
        if (alive) setError(cause.message)
      })
    return () => {
      alive = false
    }
  }, [termCode, sectionCode, includeCancelled])

  const exportUrl = `/api/monitor/${termCode}/roster/${sectionCode}/export${
    includeCancelled ? '?includeCancelled=true' : ''
  }`

  return (
    <div className="space-y-4">
      <PageHeader
        title={
          <>
            Danh sách sinh viên · <span className="font-mono">{sectionCode}</span>
          </>
        }
        description={
          roster ? (
            <>
              {roster.section.courseCode} · {roster.section.courseName} · sĩ số{' '}
              {roster.section.capacity} · đã đăng ký {roster.section.enrolledCount}
            </>
          ) : error ? null : (
            <Line className="w-80" />
          )
        }
        actions={
          <>
            <label className="inline-flex min-h-11 items-center gap-2 text-sm text-ink md:mr-2">
              <input
                type="checkbox"
                className="size-5"
                checked={includeCancelled}
                onChange={(event) => setIncludeCancelled(event.target.checked)}
              />
              Hiện dòng đã huỷ
            </label>
            <a
              aria-label="Xuất Excel danh sách sinh viên"
              href={exportUrl}
              download
              className={`${buttonClass()} max-md:ml-auto`}
            >
              Xuất Excel
            </a>
          </>
        }
      />
      {error && termCode ? (
        <LoadError>{error}</LoadError>
      ) : error ? (
        <Banner tone="danger">{error}</Banner>
      ) : null}
      <Card flush>
        <div className="overflow-x-auto">
          <table className="data-table w-full border-collapse md:min-w-[820px]">
            <thead className="bg-neutral-50">
              <tr>
                <th className={TH}>STT</th>
                <th className={TH}>MSSV</th>
                <th className={TH}>Họ tên</th>
                <th className={TH}>Khoá</th>
                <th className={TH}>Hệ đào tạo</th>
                <th className={TH}>Hình thức học</th>
                <th className={TH}>Trạng thái dòng</th>
              </tr>
            </thead>
            <tbody>
              {!roster && !error ? <SkeletonRows columns={ROSTER_COLUMNS} rows={10} /> : null}
              {(roster?.rows ?? []).map((row) => (
                <tr key={`${row.studentCode}-${row.status}`} className="border-t border-line">
                  <td data-label="STT" className={`${TD} tabular`}>
                    {row.stt}
                  </td>
                  <td data-label="MSSV" className={`${TD} font-mono`}>
                    {row.studentCode}
                  </td>
                  <td data-cell="title" className={TD}>
                    {row.fullName}
                  </td>
                  <td data-label="Khoá" className={TD}>
                    {row.cohortCode}
                  </td>
                  <td data-label="Hệ đào tạo" className={TD}>
                    {row.systemCode}
                  </td>
                  <td data-label="Hình thức học" className={TD}>
                    {row.attemptTypeLabel}
                  </td>
                  <td data-label="Trạng thái dòng" className={TD}>
                    {row.statusLabel}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {roster?.rows.length === 0 ? (
            <p className="p-4 text-sm text-muted">Không có dòng nào để hiển thị.</p>
          ) : null}
        </div>
      </Card>
    </div>
  )
}
