'use client'

import { ButtonSkeleton, Line, LoadingRegion, times } from './primitives'
import { Card, chipClass, Skeleton } from '@/components/ui'
import { DAY_LABELS } from '@/lib/registration'

const pageTitle = 'text-2xl font-bold text-ink md:text-3xl'

/** Hero and milestones of the student home; the page keeps its heading and shortcuts real. */
export function StudentHomeBody() {
  return (
    <LoadingRegion label="Đang tải lịch đăng ký" className="space-y-6">
      <section className="hero-panel rounded-lg p-5 text-white md:p-7">
        <div className="relative z-[1] grid gap-6 lg:grid-cols-[1fr_auto] lg:items-end">
          <div className="min-w-0">
            <Line className="w-52" />
            <div className="mt-2">
              <Line size="3xl" className="w-80" />
            </div>
            <div className="mt-2">
              <Line className="w-96" />
            </div>
            <div className="mt-5 flex flex-wrap gap-3">
              <Skeleton className="h-9.5 w-44" />
              <Skeleton className="h-9.5 w-32" />
            </div>
          </div>
          <Skeleton className="h-12 w-full lg:w-48" />
        </div>
      </section>
      <section className="panel rounded-lg p-5 md:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="eyebrow">Khung giờ của bạn</p>
            <h2 className="mt-1 text-xl font-semibold text-ink">Các mốc cần nhớ</h2>
          </div>
          <Line className="w-32" />
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {times(2).map((item) => (
            <div key={item} className="rounded-md bg-page p-4">
              <Line size="xs" className="w-20" />
              <div className="mt-2">
                <Line className="w-36" />
              </div>
              <div className="mt-1">
                <Line size="xs" className="w-32" />
              </div>
            </div>
          ))}
        </div>
        <div className="mt-5">
          <div className="mb-2 flex justify-between text-xs text-muted">
            <span>Tiến độ phiếu</span>
            <Line size="xs" className="w-8" />
          </div>
          <Skeleton className="h-2 w-full rounded-full" />
        </div>
      </section>
    </LoadingRegion>
  )
}

export function StudentHomeSkeleton() {
  return (
    <div className="space-y-6 pb-8">
      <header>
        <p className="eyebrow">Cổng học vụ UIT</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-ink md:text-4xl">Trang chủ</h1>
        <p className="mt-2 max-w-prose text-sm text-muted">
          Mọi mốc đăng ký, phiếu học phần và học phí của bạn ở cùng một chỗ.
        </p>
      </header>
      <StudentHomeBody />
      <div aria-hidden="true">
        <p className="eyebrow mb-3">Đi đến</p>
        <div className="grid gap-3 md:grid-cols-3 md:gap-4">
          {times(3).map((item) => (
            <div
              key={item}
              className="panel flex items-center gap-4 rounded-lg p-4 md:flex-col md:items-start md:p-5"
            >
              <Skeleton className="size-6 rounded-sm" />
              <div className="w-full min-w-0 flex-1">
                <Line size="base" className="w-32" />
                <div className="mt-1">
                  <Line className="w-48" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function CourseCardSkeleton() {
  return (
    <li className="rounded-md border border-line bg-surface p-4 lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-4">
      <div className="min-w-0">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <Line className="w-36" />
            <Line className="w-44" />
          </div>
          <Skeleton className="h-6 w-20 shrink-0 rounded-sm" />
        </div>
        <div className="mt-2">
          <Line size="xs" className="w-52" />
        </div>
        <div className="mt-3">
          <Skeleton className="h-6 w-36 rounded-sm" />
        </div>
        <div className="mt-3 flex items-center gap-3">
          <Skeleton className="h-1.5 flex-1 rounded-full" />
          <Line size="xs" className="w-14" />
        </div>
      </div>
      <ButtonSkeleton className="mt-3 w-full md:ml-auto md:w-24 lg:mt-0" />
    </li>
  )
}

/** Swipeable filter row, laid out exactly like the real one. */
const chipRow = '-mx-4 flex gap-2 overflow-x-hidden px-4 md:mx-0 md:flex-wrap md:px-0'

export function RegistrationSkeleton() {
  return (
    <LoadingRegion label="Đang tải danh sách lớp" className="space-y-4 pb-24 md:space-y-5 lg:pb-0">
      <header>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className={pageTitle}>Đăng ký học phần</h1>
          <Skeleton className="h-6 w-24 rounded-sm" />
        </div>
        <div className="mt-1">
          <Line className="w-72" />
        </div>
      </header>
      <Skeleton className="h-12 w-full rounded-sm" />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(320px,0.55fr)] xl:gap-6">
        <Card>
          <h2 className="text-lg font-semibold text-ink">Môn mở trong kỳ</h2>
          <p className="mt-1 text-xs text-muted">
            Lớp LT và nhóm thực hành là hai dòng riêng. Huỷ một trong hai thì huỷ luôn cái kia.
          </p>
          <div aria-hidden="true" className="mt-3 grid gap-3">
            <Skeleton className="h-12 w-full rounded-sm" />
            <div className={chipRow}>
              {['Còn chỗ', 'Không trùng lịch', 'LT', 'TH'].map((label) => (
                <span
                  key={label}
                  className={`inline-flex items-center justify-center ${chipClass(false)}`}
                >
                  {label}
                </span>
              ))}
              <Skeleton className="h-11 w-32 shrink-0 rounded-sm" />
            </div>
            <div className={chipRow}>
              {Object.values(DAY_LABELS).map((label) => (
                <span
                  key={label}
                  className={`inline-flex items-center justify-center ${chipClass(false)}`}
                >
                  {label}
                </span>
              ))}
            </div>
          </div>
          <ul aria-hidden="true" className="mt-4 grid gap-3 md:max-lg:grid-cols-2 2xl:grid-cols-2">
            {times(6).map((item) => (
              <CourseCardSkeleton key={item} />
            ))}
          </ul>
        </Card>
        <div className="min-w-0 lg:self-start">
          <Card>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold text-ink">Phiếu đăng ký học phần</h2>
              <Line className="w-20" />
            </div>
            <Skeleton className="mt-3 h-1.5 w-full rounded-full" />
            <div className="mt-4 space-y-2">
              {times(3).map((item) => (
                <div
                  key={item}
                  className="flex items-center justify-between gap-2 rounded-sm border border-line p-3"
                >
                  <div className="min-w-0 flex-1">
                    <Line className="w-28" />
                    <Line size="xs" className="w-40" />
                  </div>
                  <ButtonSkeleton className="w-20 shrink-0" />
                </div>
              ))}
            </div>
            <Skeleton className="mt-4 h-11 w-full rounded-sm" />
          </Card>
        </div>
      </div>
    </LoadingRegion>
  )
}

/** Sessions sketched into the week grid: `[day column, first slot, slot count]`. */
const SESSIONS = [
  [0, 1, 3],
  [1, 6, 3],
  [2, 2, 3],
  [3, 7, 3],
  [4, 1, 4],
] as const

export function ScheduleSkeleton() {
  const days = Object.values(DAY_LABELS)
  return (
    <LoadingRegion label="Đang tải lịch học" className="space-y-4 pb-8">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className={pageTitle}>Lịch học</h1>
          <div className="mt-1">
            <Line className="w-52" />
          </div>
        </div>
        <ButtonSkeleton className="w-48" />
      </header>
      <div aria-hidden="true" className="grid grid-cols-[auto_auto] gap-2 md:flex">
        {['Học kỳ đang học', 'Học kỳ đang đăng ký'].map((label) => (
          <span
            key={label}
            className={`inline-flex items-center justify-center ${chipClass(false)}`}
          >
            {label}
          </span>
        ))}
      </div>
      <Card>
        <div className="flex items-center justify-between gap-3 md:justify-start">
          <span className="text-sm font-medium text-ink">Tuần học</span>
          <Skeleton className="h-11 w-40 rounded-sm" />
        </div>
        <div className="mt-3 grid grid-cols-7 gap-1 md:hidden">
          {days.map((label) => (
            <div
              key={label}
              className="flex min-h-14 flex-col items-center justify-center rounded-sm border border-line text-sm font-medium text-muted"
            >
              {label}
              <Line size="xs" className="w-4" />
            </div>
          ))}
        </div>
        <div className="mt-4 space-y-2 md:hidden">
          {times(2).map((item) => (
            <div key={item} className="rounded-sm border border-line p-3">
              <Line className="w-40" />
              <div className="mt-1">
                <Line className="w-48" />
              </div>
              <div className="mt-1">
                <Line size="xs" className="w-44" />
              </div>
              <div className="mt-1">
                <Line size="xs" className="w-32" />
              </div>
            </div>
          ))}
        </div>
        <div aria-hidden="true" className="mt-4 hidden md:block">
          <div className="mb-3">
            <Line size="base" className="w-80" />
          </div>
          <table className="w-full table-fixed border-collapse">
            <thead>
              <tr>
                <th className="w-11 border border-line bg-page px-1 py-2 text-xs font-semibold text-muted lg:w-16">
                  Tiết
                </th>
                {days.map((label) => (
                  <th
                    key={label}
                    className="border border-line bg-page px-1 py-2 text-center text-xs font-semibold text-muted"
                  >
                    {label}
                    <span className="mt-0.5 flex h-4 items-center justify-center">
                      <Skeleton className="h-2.5 w-8 rounded-sm" />
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {times(10).map((row) => (
                <tr key={row}>
                  <th className="tabular border border-line bg-page px-1 py-1 text-xs font-medium text-muted">
                    {row + 1}
                  </th>
                  {days.map((label, column) => {
                    const slot = row + 1
                    const session = SESSIONS.find(([day]) => day === column)
                    if (session && session[1] < slot && slot < session[1] + session[2]) return null
                    const starts = session?.[1] === slot
                    return (
                      <td
                        key={label}
                        rowSpan={starts ? session[2] : undefined}
                        className="h-9 border border-line p-1.5 align-top lg:h-12 lg:p-2"
                      >
                        {starts ? (
                          <>
                            <Line size="xs" className="w-20" />
                            <Line size="xs" className="w-full" />
                            <Line size="xs" className="w-16" />
                          </>
                        ) : null}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </LoadingRegion>
  )
}

/** Rows of the "Phiếu thu của tôi" card. */
export function MyReceiptsSkeleton() {
  return (
    <>
      {times(2).map((item) => (
        <div
          key={item}
          aria-hidden="true"
          className="flex items-center justify-between gap-3 px-4 py-3"
        >
          <div>
            <Line className="w-32" />
            <Line size="xs" className="w-44" />
          </div>
          <Line size="base" className="w-24" />
        </div>
      ))}
    </>
  )
}

/** Same box as the generated QR image, so nothing below it moves. */
export function QrSkeleton() {
  return <Skeleton className="aspect-square w-full max-w-60 md:max-w-48" />
}

export function TuitionSkeleton() {
  return (
    <LoadingRegion label="Đang tải học phí" className="space-y-5">
      <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className={pageTitle}>Học phí</h1>
          <div className="mt-1">
            <Line className="w-52" />
          </div>
        </div>
        <div className="md:w-80">
          <span className="mb-1 block text-xs font-medium text-muted">Học kỳ</span>
          <Skeleton className="h-11 w-full rounded-sm" />
        </div>
      </header>
      <div className="flex flex-col gap-5 md:grid md:grid-cols-2 md:items-start lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] xl:gap-6">
        <div className="contents md:flex md:min-w-0 md:flex-col md:gap-5 xl:gap-6">
          <div className="order-1 min-w-0">
            <Card className="space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
                <Line size="base" className="w-56" />
                <Skeleton className="h-6.5 w-20 rounded-full" />
              </div>
              {['Số tiền đăng ký', 'Giảm trừ', 'Số tiền phải đóng', 'Đã thanh toán'].map(
                (label) => (
                  <div key={label} className="flex items-baseline justify-between gap-4 py-2">
                    <span className="text-sm text-muted">{label}</span>
                    <Line className="w-24" />
                  </div>
                ),
              )}
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                <span className="text-sm font-semibold text-ink">Số tiền còn lại</span>
                <Line size="3xl" className="w-40" />
              </div>
              <div className="pt-2">
                <Line size="xs" className="w-60" />
              </div>
            </Card>
          </div>
          <section className="order-4 min-w-0">
            <h2 className="mb-2 text-base font-semibold text-ink">Sổ cái công nợ</h2>
            <Card>
              {times(3).map((item) => (
                <div
                  key={item}
                  className="flex items-start justify-between gap-3 border-l-2 border-line py-3 pl-4"
                >
                  <div className="min-w-0">
                    <Line className="w-40" />
                    <div className="mt-1">
                      <Line size="xs" className="w-28" />
                    </div>
                  </div>
                  <Line className="w-24" />
                </div>
              ))}
            </Card>
          </section>
        </div>
        <div className="contents md:flex md:min-w-0 md:flex-col md:gap-5 xl:gap-6">
          <div className="order-2 min-w-0">
            <Card className="space-y-3">
              <h2 className="text-base font-semibold text-ink">Cách đóng học phí</h2>
              <div className="flex flex-col items-center gap-3">
                <QrSkeleton />
                <ButtonSkeleton className="w-36" />
              </div>
              <div className="border-t border-line pt-1">
                {[
                  'Ngân hàng',
                  'Số tài khoản',
                  'Chủ tài khoản',
                  'Số tiền',
                  'Nội dung chuyển khoản',
                ].map((label) => (
                  <div
                    key={label}
                    className="flex min-h-14 items-center justify-between gap-3 border-b border-line py-2 last:border-0"
                  >
                    <div className="min-w-0">
                      <p className="text-xs text-muted">{label}</p>
                      <Line className="w-36" />
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-xs text-muted">
                Giữ nguyên nội dung chuyển khoản để hệ thống tự ghi nhận. Có thể chuyển nhiều lần.
              </p>
            </Card>
          </div>
          <section className="order-5 min-w-0">
            <h2 className="mb-2 text-base font-semibold text-ink">Phiếu thu của tôi</h2>
            <Card flush className="divide-y divide-line">
              <MyReceiptsSkeleton />
            </Card>
          </section>
        </div>
      </div>
    </LoadingRegion>
  )
}

export function ReceiptSkeleton() {
  return (
    <LoadingRegion label="Đang tải phiếu thu" className="mx-auto max-w-3xl space-y-4">
      <div>
        <span className="inline-flex min-h-11 items-center text-sm text-muted">← Về học phí</span>
        <h1 className={`mt-1 ${pageTitle}`}>Chi tiết phiếu thu</h1>
        <Line className="w-40" />
      </div>
      <div className="flex flex-wrap gap-2">
        {['w-24', 'w-28', 'w-28', 'w-24'].map((width, index) => (
          <ButtonSkeleton key={index} className={width} />
        ))}
      </div>
      <Card>
        <div className="flex flex-col items-center border-b border-line pb-3">
          <Skeleton className="mb-2 h-11 w-13.5" />
          <Line size="base" className="w-72" />
          <div className="mt-2">
            <Line size="lg" className="w-56" />
          </div>
          <Line className="w-44" />
          <Line size="xs" className="w-36" />
        </div>
        <div className="mt-3 space-y-1 text-sm">
          {['MSSV', 'Họ tên', 'Khoá', 'Hệ đào tạo', 'Học kỳ', 'Kênh thu', 'Ghi chú'].map(
            (label) => (
              <div key={label} className="flex justify-between gap-4">
                <span className="text-muted">{label}</span>
                <Line className="w-32" />
              </div>
            ),
          )}
        </div>
        <div className="mt-4 flex flex-col items-center border-t-2 border-line pt-3">
          <p className="text-xs text-muted uppercase">Số tiền thu</p>
          <Line size="xl" className="w-36" />
          <div className="mt-1">
            <Line className="w-64" />
          </div>
        </div>
        <div className="mt-8 flex justify-between text-xs text-muted">
          <span>Người nộp tiền</span>
          <span>Người thu tiền</span>
        </div>
      </Card>
    </LoadingRegion>
  )
}
