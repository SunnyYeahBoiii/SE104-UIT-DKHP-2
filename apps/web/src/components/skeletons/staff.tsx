'use client'

import type { ReactNode } from 'react'

import {
  ButtonSkeleton,
  FieldSkeleton,
  Line,
  LoadingRegion,
  StatCardSkeleton,
  TableSkeleton,
  times,
  type SkeletonColumn,
} from '@/components/skeletons/primitives'
import {
  Card,
  chipClass,
  PageHeader,
  Skeleton,
  StatGrid,
  tabClass,
  tabListClass,
} from '@/components/ui'

const PAGE = 'space-y-4 lg:space-y-6'
const H2 = 'text-base font-semibold text-ink md:text-lg'

/* Columns are shared by the route fallback and by the page's own table body. */

export const RECEIPT_COLUMNS: SkeletonColumn[] = [
  { label: 'Số phiếu', width: 7, cell: 'title', kind: 'link' },
  { label: 'Ngày thu', width: 7 },
  { label: 'MSSV', width: 5 },
  { label: 'Họ tên', width: 9 },
  { label: 'Học kỳ', width: 3 },
  { label: 'Số tiền', width: 6, right: true },
  { label: 'Kênh', width: 6 },
  { label: 'Người thu', width: 7 },
]

export const RECONCILIATION_COLUMNS: SkeletonColumn[] = [
  { label: 'Ngày', width: 6, cell: 'title', kind: 'link' },
  { label: 'Giao dịch ngân hàng', width: 2, right: true },
  { label: 'Giao dịch hệ thống', width: 2, right: true },
  { label: 'Đã tự ghi bù', width: 2, right: true },
  { label: 'Lệch còn lại', width: 2, right: true },
  { label: 'Trạng thái', width: 5, kind: 'pill' },
]

export const BANK_COLUMNS: SkeletonColumn[] = [
  { label: 'Thời điểm ngân hàng', width: 7 },
  { label: 'Số tiền', width: 6, cell: 'title', right: true },
  { label: 'Nội dung', width: 12 },
  { label: 'Mã thanh toán', width: 6 },
  { label: 'Trạng thái', width: 5, kind: 'pill' },
  { label: 'Sinh viên · Học kỳ', width: 7 },
  { label: 'Phiếu thu', width: 6 },
  { label: 'Nguồn', width: 7 },
  { label: '', width: 1.5, cell: 'actions', kind: 'button' },
]

export const STUDENT_COLUMNS: SkeletonColumn[] = [
  { label: 'MSSV', width: 5, kind: 'link' },
  { label: 'Họ tên', width: 9, cell: 'title' },
  { label: 'Email', width: 12 },
  { label: 'Khoá', width: 2.5 },
  { label: 'Hệ đào tạo', width: 3.5 },
  { label: 'Đối tượng đang áp dụng', width: 7 },
]

export const MONITOR_COLUMNS: SkeletonColumn[] = [
  { label: 'Mã lớp', width: 6, cell: 'title' },
  { label: 'Môn', width: 4 },
  { label: 'Hệ', width: 3 },
  { label: 'Giảng viên', width: 8 },
  { label: 'Đã đăng ký / Sĩ số', width: 10, kind: 'progress' },
  { label: 'Sửa sĩ số', width: 5, kind: 'input' },
  { label: 'BB01', width: 2.5, kind: 'link' },
]

export const UNDER_CREDIT_COLUMNS: SkeletonColumn[] = [
  { label: 'STT', width: 1.5 },
  { label: 'MSSV', width: 5 },
  { label: 'Họ tên', width: 9, cell: 'title' },
  { label: 'Khoá', width: 2.5 },
  { label: 'Tổng tín chỉ', width: 2 },
]

export const ROSTER_COLUMNS: SkeletonColumn[] = [
  { label: 'STT', width: 1.5 },
  { label: 'MSSV', width: 5 },
  { label: 'Họ tên', width: 9, cell: 'title' },
  { label: 'Khoá', width: 2.5 },
  { label: 'Hệ đào tạo', width: 3.5 },
  { label: 'Hình thức học', width: 5 },
  { label: 'Trạng thái dòng', width: 6 },
]

export const COHORT_COLUMNS: SkeletonColumn[] = [
  { label: 'Tên khoá', width: 4, cell: 'title' },
  { label: 'Năm nhập học', width: 3 },
  { label: 'Số sinh viên', width: 2.5 },
  { label: 'Số bảng phí', width: 2 },
  { label: 'Số khung giờ', width: 2 },
  { label: 'Thao tác', width: 9, cell: 'actions', kind: 'button' },
]

export const GROUP_COLUMNS: SkeletonColumn[] = [
  { label: 'Tên đối tượng', width: 11, cell: 'title' },
  { label: 'Tỉ lệ giảm', width: 3 },
  { label: 'Độ ưu tiên', width: 2 },
  { label: 'Số sinh viên đang thuộc', width: 2 },
  { label: 'Thao tác', width: 9, cell: 'actions', kind: 'button' },
]

const FEE_COLUMNS: SkeletonColumn[] = [
  { label: 'Khoá', width: 3, cell: 'title' },
  { label: 'Hệ đào tạo', width: 3.5 },
  { label: 'Học phí cố định / học kỳ chính', width: 6 },
  { label: 'Đơn giá LT', width: 5 },
  { label: 'Đơn giá TH', width: 5 },
  { label: 'Số sinh viên', width: 2 },
  { label: 'Thao tác', width: 5, cell: 'actions', kind: 'button' },
]

const OFFERED_COLUMNS: SkeletonColumn[] = [
  { label: 'Mã môn', width: 4, cell: 'title' },
  { label: 'Tên môn', width: 13 },
  { label: 'Loại', width: 4 },
  { label: 'Tín chỉ kỳ này', width: 5, kind: 'input' },
  { label: 'Mặc định', width: 2 },
  { label: 'Số lớp', width: 2 },
  { label: 'Tổng sĩ số', width: 2.5 },
]

const BM7_COLUMNS: SkeletonColumn[] = [
  { label: 'STT', width: 1.5 },
  { label: 'MSSV', width: 5 },
  { label: 'Họ tên', width: 10, cell: 'title' },
  { label: 'Số tiền đăng ký', width: 6, right: true },
  { label: 'Số tiền phải đóng', width: 6, right: true },
  { label: 'Số tiền còn lại', width: 6, right: true },
]

const LEDGER_COLUMNS: SkeletonColumn[] = [
  { label: 'Thời điểm', width: 7 },
  { label: 'Loại dòng', width: 6, cell: 'title' },
  { label: 'Diễn giải', width: 12 },
  { label: 'Ghi nợ', width: 5, right: true },
  { label: 'Ghi có', width: 5, right: true },
  { label: 'Số dư luỹ kế', width: 5, right: true },
  { label: 'Người tạo', width: 5 },
  { label: 'Liên quan', width: 5 },
]

/* Dashboards */

const DASHBOARD_GRID =
  'grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]'

export function TodoListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <Card>
      <Line size="lg" className="w-36" />
      <ul className="mt-3 space-y-2">
        {times(rows).map((row) => (
          <li
            key={row}
            className="flex items-start justify-between gap-3 rounded-sm border border-line p-3"
          >
            <span className="min-w-0 flex-1">
              <Line className={row % 2 ? 'w-3/5' : 'w-4/5'} />
              <Line size="xs" className="w-11/12" />
            </span>
            <Skeleton className="h-6 w-8 shrink-0" />
          </li>
        ))}
      </ul>
    </Card>
  )
}

export function TimelineSkeleton() {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Line className="w-32" />
        <Line size="xs" className="w-40" />
      </div>
      <div className="rounded-md border border-line bg-neutral-25 p-3 md:p-4 dark:bg-page">
        <div className="ml-20 flex justify-between md:ml-28">
          {times(4).map((item) => (
            <Line key={item} size="xs" className="w-10" />
          ))}
        </div>
        <div className="mt-2 space-y-2">
          {['ml-0 w-1/3', 'ml-[30%] w-1/4', 'ml-[52%] w-1/2'].map((bar) => (
            <div key={bar} className="flex items-center">
              <span className="w-20 shrink-0 md:w-28">
                <Line size="xs" className="w-14 md:w-20" />
              </span>
              <span className="min-w-0 flex-1 overflow-hidden">
                <Skeleton className={`h-6 rounded-sm ${bar}`} />
              </span>
            </div>
          ))}
        </div>
      </div>
      <Line size="xs" className="w-3/4" />
    </div>
  )
}

/** Everything under the page title of the Academic Affairs home. */
export function StaffOverviewBody() {
  return (
    <LoadingRegion label="Đang tải tổng quan…" className={PAGE}>
      <StatGrid>
        {times(4).map((item) => (
          <StatCardSkeleton key={item} />
        ))}
      </StatGrid>
      <div className={DASHBOARD_GRID}>
        <Card className="max-lg:order-2">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <Line size="lg" className="w-52" />
            <ButtonSkeleton className="w-40" />
          </div>
          <TimelineSkeleton />
        </Card>
        <TodoListSkeleton />
      </div>
    </LoadingRegion>
  )
}

/** Shown until the active role is known, so the title is a placeholder too. */
export function StaffHomeSkeleton() {
  return (
    <div className={PAGE}>
      <Line size="3xl" className="w-52" />
      <StaffOverviewBody />
    </div>
  )
}

const CHART_BARS = [35, 60, 45, 80, 55, 95, 70, 40, 65, 50, 85, 30]

export function FinanceOverviewBody() {
  return (
    <LoadingRegion label="Đang tải tình hình thu…" className={PAGE}>
      <StatGrid>
        <StatCardSkeleton label="Số tiền phải đóng" />
        <StatCardSkeleton label="Đã thu" detail />
        <StatCardSkeleton label="Số tiền còn lại" />
        <StatCardSkeleton label="Tỉ lệ đã đóng đủ" detail />
      </StatGrid>
      <div className={DASHBOARD_GRID}>
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Line size="lg" className="w-64" />
            <Line size="xs" className="w-40" />
          </div>
          <div className="mt-4 flex h-40 items-end gap-1 border-b border-line md:h-48 md:gap-2 xl:h-64">
            {CHART_BARS.map((height, index) => (
              <span key={index} className="flex h-full flex-1 items-end justify-center">
                <span className="block w-full max-w-10" style={{ height: `${height}%` }}>
                  <Skeleton className="h-full w-full rounded-b-none" />
                </span>
              </span>
            ))}
          </div>
          <div className="mt-2 flex justify-between">
            <Line size="xs" className="w-14" />
            <Line size="xs" className="w-14" />
          </div>
          <div className="mt-5">
            <Line className="w-56" />
          </div>
          <Skeleton className="mt-2 h-20 w-full md:h-24" />
        </Card>
        <TodoListSkeleton />
      </div>
    </LoadingRegion>
  )
}

/* Finance */

function FilterSkeleton({ labels, className }: { labels: string[]; className: string }) {
  return (
    <div className={className}>
      {labels.map((label) => (
        <FieldSkeleton key={label} label={label} gap="space-y-1" />
      ))}
    </div>
  )
}

function ReceiptsSkeleton() {
  return (
    <LoadingRegion label="Đang tải phiếu thu…" className="space-y-4">
      <PageHeader title="Phiếu thu" />
      <Card>
        <FilterSkeleton
          labels={['Học kỳ', 'Kênh thu', 'Người thu', 'Từ ngày', 'Đến ngày']}
          className="grid grid-cols-2 gap-3 max-md:*:first:col-span-2 md:grid-cols-6 md:*:col-span-2 md:*:nth-4:col-span-3 md:*:nth-5:col-span-3 xl:grid-cols-5 xl:*:col-span-1!"
        />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <Line className="w-64" />
          <ButtonSkeleton className="w-24" />
        </div>
      </Card>
      <Card flush>
        <TableSkeleton columns={RECEIPT_COLUMNS} rows={10} minWidth="md:min-w-[920px]" />
      </Card>
    </LoadingRegion>
  )
}

function ReconciliationSkeleton() {
  return (
    <LoadingRegion label="Đang tải danh sách đối soát…" className="space-y-4">
      <PageHeader title="Đối soát" />
      <Skeleton className="h-10 w-full rounded-sm md:h-11" />
      <Card flush>
        <TableSkeleton columns={RECONCILIATION_COLUMNS} minWidth="md:min-w-[800px]" />
      </Card>
    </LoadingRegion>
  )
}

export function ReconciliationDetailBody() {
  return (
    <LoadingRegion label="Đang tải chi tiết đối soát…" className="space-y-4">
      <Card>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {['Ngân hàng', 'Hệ thống', 'Tự ghi bù', 'Lệch còn lại', 'Trạng thái'].map((label) => (
            <div key={label} className="rounded-sm border border-line p-3">
              <p className="text-xs text-muted">{label}</p>
              <Line size="lg" className="w-12" />
            </div>
          ))}
        </div>
      </Card>
      {times(2).map((item) => (
        <Card key={item}>
          <div className="mb-3">
            <Line size="lg" className="w-40" />
          </div>
          <div className="space-y-2 rounded-md border border-line p-3">
            {times(3).map((row) => (
              <Line key={row} className={row === 2 ? 'w-2/3' : 'w-full'} />
            ))}
          </div>
        </Card>
      ))}
    </LoadingRegion>
  )
}

function ReconciliationDetailSkeleton() {
  return (
    <div className="space-y-4">
      <PageHeader title="Chi tiết đối soát" actions={<ButtonSkeleton className="w-56" />} />
      <Skeleton className="h-10 w-full rounded-sm md:h-11" />
      <ReconciliationDetailBody />
    </div>
  )
}

function BankSkeleton() {
  return (
    <LoadingRegion label="Đang tải giao dịch…" className={PAGE}>
      <PageHeader
        title="Giao dịch ngân hàng"
        description="Gán giao dịch chuyển khoản chưa khớp cho sinh viên, hoặc bỏ qua kèm lý do."
      />
      <div className="flex gap-2 overflow-x-auto">
        {['Chưa khớp', 'Tất cả', 'Bỏ qua'].map((label, index) => (
          <span key={label} className={`inline-flex items-center gap-2 ${chipClass(index === 0)}`}>
            {label}
            {index === 0 ? <Skeleton className="h-5 w-6 rounded-full" /> : null}
          </span>
        ))}
      </div>
      <Card flush>
        <TableSkeleton
          columns={BANK_COLUMNS}
          cellClass="px-3 py-3"
          headClass="bg-brand-50"
          minWidth="md:min-w-[960px]"
        />
      </Card>
    </LoadingRegion>
  )
}

export function Bm7Body() {
  return (
    <LoadingRegion label="Đang tải báo cáo…">
      <Card>
        <div className="mb-3 flex flex-col items-center">
          <Line size="base" className="w-96" />
          <Line className="w-80" />
        </div>
        <div className="rounded-md border border-line">
          <TableSkeleton columns={BM7_COLUMNS} rows={12} minWidth="md:min-w-[760px]" />
        </div>
      </Card>
    </LoadingRegion>
  )
}

function Bm7Skeleton() {
  return (
    <div className="space-y-4">
      <PageHeader
        title="Báo cáo công nợ (BM7)"
        actions={
          <>
            <ButtonSkeleton className="w-36" />
            <ButtonSkeleton className="w-28" />
            <ButtonSkeleton className="w-24" />
          </>
        }
      />
      <Card>
        <FilterSkeleton
          labels={['Học kỳ', 'Khoá', 'Hệ đào tạo', 'Đối tượng ưu tiên']}
          className="grid gap-3 md:grid-cols-2 xl:grid-cols-4"
        />
        <p className="mt-3 text-xs text-muted">Ba con số luôn tính lại từ sổ cái.</p>
      </Card>
      <Bm7Body />
    </div>
  )
}

export function DebtBody() {
  return (
    <LoadingRegion label="Đang tải công nợ…" className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Line size="lg" className="w-64" />
            <Line className="w-48" />
          </div>
          <div className="grid grid-cols-2 gap-3 max-md:w-full md:flex md:gap-8 md:text-right">
            {['Tổng còn nợ mọi học kỳ', 'Số dư có'].map((label) => (
              <div key={label}>
                <p className="text-xs text-muted">{label}</p>
                <Line size="xl" className="w-28 md:ml-auto" />
              </div>
            ))}
          </div>
        </div>
        <Skeleton className="mt-4 h-11 w-full rounded-sm md:w-96" />
      </Card>
      <Card>
        <h2 className={`mb-3 ${H2}`}>Tóm tắt BM7 theo học kỳ</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {['Số tiền đăng ký', 'Số tiền phải đóng', 'Đã thanh toán', 'Số tiền còn lại'].map(
            (label) => (
              <div key={label} className="rounded-sm border border-line p-3">
                <p className="text-xs text-muted">{label}</p>
                <div className="mt-1">
                  <Line size="lg" className="w-24" />
                </div>
              </div>
            ),
          )}
        </div>
      </Card>
      <Card>
        <h2 className={H2}>Sổ cái công nợ</h2>
        <div className="mt-1">
          <Line size="xs" className="w-80" />
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {['w-24', 'w-32', 'w-28', 'w-20'].map((width) => (
            <Skeleton key={width} className={`h-6 rounded-full ${width}`} />
          ))}
        </div>
        <div className="mt-3 rounded-md border border-line">
          <TableSkeleton columns={LEDGER_COLUMNS} rows={6} minWidth="md:min-w-[980px]" />
        </div>
      </Card>
    </LoadingRegion>
  )
}

function DebtSkeleton() {
  return (
    <LoadingRegion label="Đang tải trang công nợ…" className="space-y-4">
      <PageHeader title="Công nợ sinh viên" />
      <Card>
        <div className="grid gap-3 md:max-w-2xl md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
          <FieldSkeleton label="Mã số sinh viên" gap="space-y-1" tall />
          <ButtonSkeleton className="w-full md:w-32" />
        </div>
      </Card>
    </LoadingRegion>
  )
}

export function FinanceSettingsBody() {
  return (
    <LoadingRegion label="Đang tải bảng phí và tham số…" className={PAGE}>
      <Card className="space-y-4">
        <div>
          <h2 className={H2}>Đơn giá tín chỉ mặc định</h2>
          <p className="mt-1 text-sm text-muted">
            Chỉ là giá điền sẵn khi lập bảng phí mới. Bảng phí đã có không đổi theo.
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <FieldSkeleton label="Đơn giá LT (đồng)" tall />
          <FieldSkeleton label="Đơn giá TH (đồng)" tall />
        </div>
        <ButtonSkeleton className="w-44" />
      </Card>
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className={H2}>Bảng phí theo (khoá, hệ)</h2>
            <p className="mt-1 text-sm text-muted">
              Thay đổi không hồi tố. Dòng đăng ký đã chốt đơn giá lúc đăng ký; học phí cố định đã
              ghi nợ không đổi.
            </p>
          </div>
          <ButtonSkeleton className="w-40" />
        </div>
        <TableSkeleton
          columns={FEE_COLUMNS}
          rows={6}
          cellClass="px-4 py-3"
          headClass="uppercase tracking-wide"
          minWidth="md:min-w-[760px]"
        />
      </Card>
      <Card className="space-y-4">
        <div>
          <h2 className={H2}>Tài khoản nhận học phí</h2>
          <p className="mt-1 text-sm text-muted">
            Mã QR học phí và webhook SePay kiểm tra tài khoản này.
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-[1fr_1fr_1.6fr] tablet:[&>:last-child]:col-span-2">
          <FieldSkeleton label="Ngân hàng" tall />
          <FieldSkeleton label="Số tài khoản" tall />
          <FieldSkeleton label="Chủ tài khoản" tall />
        </div>
      </Card>
    </LoadingRegion>
  )
}

function FinanceSettingsSkeleton() {
  return (
    <div className={PAGE}>
      <PageHeader
        title="Bảng phí và tham số"
        description="Phòng Tài vụ quản lý đơn giá, bảng phí và tài khoản nhận học phí. Mọi thay đổi đều có xác nhận và được ghi vào nhật ký kiểm toán."
      />
      <FinanceSettingsBody />
    </div>
  )
}

/** Rows of "receipts in this shift"; the heading and total belong to the page. */
export function ShiftReceiptsSkeleton() {
  return times(4).map((row) => (
    <div key={row} aria-hidden="true" className="flex items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <Line className="w-28" />
        <Line size="xs" className="w-4/5" />
      </div>
      <Line className="w-20" />
    </div>
  ))
}

export function CounterStudentSkeleton() {
  return (
    <LoadingRegion
      label="Đang tìm sinh viên…"
      className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-6"
    >
      <Card className="space-y-4">
        <div>
          <Line size="lg" className="w-48" />
          <Line className="w-56" />
          <div className="mt-1">
            <Line size="xs" className="w-64" />
          </div>
        </div>
        <div>
          <h3 className="mb-2 text-sm font-semibold text-ink">Công nợ từng học kỳ</h3>
          <div className="space-y-4 border-t border-line pt-3">
            {times(3).map((row) => (
              <div key={row} className="flex justify-between gap-4">
                <Line className="w-36" />
                <Line className="w-24" />
              </div>
            ))}
          </div>
        </div>
      </Card>
      <Card className="space-y-4">
        <h2 className="text-sm font-semibold text-ink">Phiếu thu mới</h2>
        <FieldSkeleton label="Học kỳ" />
        <FieldSkeleton label="Số tiền thu" tall />
        <div className="flex items-baseline justify-between">
          <span className="text-sm text-muted">Còn lại sau lần thu</span>
          <Line size="xl" className="w-24" />
        </div>
        <FieldSkeleton label="Ghi chú (tuỳ chọn)" tall />
        <ButtonSkeleton className="w-full" />
      </Card>
    </LoadingRegion>
  )
}

function CounterSkeleton() {
  return (
    <LoadingRegion label="Đang tải trang thu tại quầy…" className={PAGE}>
      <PageHeader
        title="Thu tại quầy"
        description="Gõ mã số sinh viên, ghi nhận và in phiếu thu BM6."
      />
      <div className="grid grid-cols-1 items-start gap-4 lg:gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <Card>
          <FieldSkeleton label="MSSV" tall />
          <div className="mt-2">
            <Line size="xs" className="w-60" />
          </div>
        </Card>
        <div className="min-w-0 space-y-2">
          <div className="flex items-baseline justify-between">
            <h2 className="text-sm font-semibold text-ink">Phiếu thu ca này</h2>
            <Line className="w-20" />
          </div>
          <Card flush className="divide-y divide-line">
            <ShiftReceiptsSkeleton />
          </Card>
        </div>
      </div>
    </LoadingRegion>
  )
}

/* Academic Affairs */

function StudentListSkeleton() {
  return (
    <LoadingRegion label="Đang tải danh sách sinh viên…" className={PAGE}>
      <PageHeader
        title="Danh sách sinh viên"
        description="Quản lý hồ sơ và tài khoản của Phòng Đào tạo."
        actions={<ButtonSkeleton className="w-36" />}
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))_auto] xl:items-end">
        <FieldSkeleton
          label="Tìm MSSV hoặc họ tên"
          gap="space-y-1"
          className="col-span-2 md:col-span-3 xl:col-span-1"
        />
        {['Lọc theo khoá', 'Lọc theo hệ đào tạo', 'Lọc theo đối tượng ưu tiên'].map((label) => (
          <FieldSkeleton key={label} label={label} gap="space-y-1" />
        ))}
        <ButtonSkeleton className="w-full self-end md:col-span-3 md:w-16 xl:col-span-1" />
      </div>
      <Card flush>
        <TableSkeleton
          columns={STUDENT_COLUMNS}
          rows={10}
          cellClass="p-3"
          headClass="bg-neutral-50 uppercase"
          minWidth="md:min-w-[880px]"
        />
      </Card>
    </LoadingRegion>
  )
}

export function StudentDetailSkeleton() {
  return (
    <LoadingRegion label="Đang tải hồ sơ sinh viên…" className={PAGE}>
      <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-start md:justify-between md:gap-4">
        <div className="min-w-0">
          <Line size="3xl" className="w-64" />
          <div className="mt-1">
            <Line className="w-72" />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ButtonSkeleton className="w-24" />
          <ButtonSkeleton className="w-36" />
        </div>
      </div>
      <Card>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {times(11).map((item) => (
            <div key={item}>
              <Line size="xs" className="w-20" />
              <div className="mt-1">
                <Line size="base" className={item % 2 ? 'w-32' : 'w-44'} />
              </div>
            </div>
          ))}
        </div>
      </Card>
      <Card>
        <div className="mb-4">
          <Line size="base" className="w-52" />
        </div>
        <div className="rounded-sm border border-line p-4">
          <Line size="base" className="w-60" />
          <div className="mt-3 space-y-3">
            {times(4).map((item) => (
              <Line key={item} className={item % 2 ? 'w-3/4' : 'w-full'} />
            ))}
          </div>
        </div>
      </Card>
    </LoadingRegion>
  )
}

function MonitorSkeleton() {
  return (
    <LoadingRegion label="Đang tải số liệu đăng ký…" className="space-y-4">
      <PageHeader
        title="Theo dõi đăng ký"
        description={<Line className="w-40" />}
        actions={<Skeleton className="h-11 w-full rounded-sm md:w-56" />}
      />
      <Card flush>
        <div className={`${tabListClass} md:px-2`}>
          {['Lớp học phần', 'Dưới tín chỉ tối thiểu'].map((label, index) => (
            <span key={label} className={`inline-flex items-center ${tabClass(index === 0)}`}>
              {label}
            </span>
          ))}
        </div>
        <div className="space-y-4 pt-4">
          <div className="grid gap-2 px-4 md:px-5 xl:flex xl:items-center">
            <div className="flex gap-2 max-md:flex-wrap">
              {['w-18', 'w-20', 'w-16', 'w-32'].map((width) => (
                <ButtonSkeleton key={width} className={width} />
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2 xl:ml-auto xl:w-96">
              <ButtonSkeleton className="w-full" />
              <ButtonSkeleton className="w-full" />
            </div>
          </div>
          <TableSkeleton
            columns={MONITOR_COLUMNS}
            headClass="bg-neutral-50 uppercase tracking-wide"
            minWidth="md:min-w-[780px]"
          />
        </div>
      </Card>
    </LoadingRegion>
  )
}

function RosterSkeleton() {
  return (
    <LoadingRegion label="Đang tải danh sách lớp…" className="space-y-4">
      <PageHeader
        title="Danh sách sinh viên"
        description={<Line className="w-80" />}
        actions={
          <>
            <Line className="w-36" />
            <ButtonSkeleton className="w-28" />
          </>
        }
      />
      <Card flush>
        <TableSkeleton
          columns={ROSTER_COLUMNS}
          headClass="bg-neutral-50 uppercase tracking-wide"
          rows={10}
          minWidth="md:min-w-[820px]"
        />
      </Card>
    </LoadingRegion>
  )
}

function CatalogSkeleton() {
  return (
    <LoadingRegion label="Đang tải danh mục…" className={PAGE}>
      <PageHeader
        title="Đối tượng ưu tiên và khoá"
        description="Phòng Đào tạo quản lý danh mục dùng để tính học phí và mở đăng ký."
        actions={<ButtonSkeleton className="w-40" />}
      />
      <Card flush>
        <div className={`${tabListClass} md:px-2`}>
          {['Đối tượng ưu tiên', 'Khoá tuyển sinh'].map((label, index) => (
            <span key={label} className={`inline-flex items-center ${tabClass(index === 0)}`}>
              {label}
            </span>
          ))}
        </div>
        <TableSkeleton
          columns={GROUP_COLUMNS}
          rows={6}
          cellClass="px-4 py-3"
          headClass="uppercase tracking-wide"
          minWidth="md:min-w-[680px]"
        />
      </Card>
    </LoadingRegion>
  )
}

export function TermsSkeleton() {
  return (
    <LoadingRegion label="Đang tải học kỳ…" className={PAGE}>
      <PageHeader
        title="Học kỳ và khung giờ"
        description="Năm học và học kỳ là dữ liệu nền. Giai đoạn chuyển tự động theo mốc thời gian."
        actions={<Skeleton className="h-8 w-60 rounded-sm" />}
      />
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className={H2}>Giới hạn tín chỉ</h2>
            <Line className="w-72" />
          </div>
          <ButtonSkeleton className="w-20" />
        </div>
      </Card>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-6 xl:grid-cols-[18rem_minmax(0,1fr)]">
        <Card className="h-fit min-w-0">
          <h2 className={`mb-3 ${H2}`}>Danh sách học kỳ</h2>
          <div className="flex gap-4 overflow-hidden lg:flex-col">
            {times(2).map((year) => (
              <div key={year} className="max-lg:shrink-0">
                <div className="mb-2">
                  <Line size="xs" className="w-20" />
                </div>
                <div className="flex gap-2 lg:flex-col lg:gap-1">
                  {times(3).map((item) => (
                    <Skeleton key={item} className="h-14 w-32 rounded-sm lg:h-11 lg:w-full" />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Card>
        <div className="min-w-0 space-y-4 lg:space-y-6">
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Line size="lg" className="w-60" />
              <Skeleton className="h-6 w-20 rounded-sm" />
            </div>
            <div className="mt-1">
              <Line size="xs" className="w-56" />
            </div>
            <div className="mt-4 grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
              {times(6).map((item) => (
                <FieldSkeleton key={item} tall />
              ))}
            </div>
            <ButtonSkeleton className="mt-4 w-36" />
            <div className="mt-6">
              <TimelineSkeleton />
            </div>
          </Card>
          <Card>
            <div className="flex items-center justify-between gap-3">
              <Line size="lg" className="w-44" />
              <ButtonSkeleton className="w-36" />
            </div>
            <div className="mt-4 space-y-2">
              {times(3).map((item) => (
                <Skeleton key={item} className="h-14 w-full rounded-sm" />
              ))}
            </div>
          </Card>
        </div>
      </div>
    </LoadingRegion>
  )
}

/** The tabbed card of the timetable page, before the term's timetable is known. */
export function TimetableBody() {
  return (
    <LoadingRegion label="Đang tải thời khoá biểu…">
      <Card>
        <div className={tabListClass}>
          {['Môn mở', 'Lớp học phần', 'Lịch tổng'].map((label, index) => (
            <span key={label} className={`inline-flex items-center ${tabClass(index === 0)}`}>
              {label}
            </span>
          ))}
        </div>
        <div className="pt-4">
          <TableSkeleton
            columns={OFFERED_COLUMNS}
            headClass="bg-neutral-50 uppercase tracking-wide"
            minWidth="md:min-w-[720px]"
          />
        </div>
      </Card>
    </LoadingRegion>
  )
}

function TimetableSkeleton() {
  return (
    <div className={PAGE}>
      <PageHeader
        title="Thời khoá biểu và lớp"
        description="Nhập thời khoá biểu học kỳ từ tệp Excel của trường; xem môn mở và lớp học phần sau khi nhập."
        actions={<Skeleton className="h-11 w-full rounded-sm md:w-64" />}
      />
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className={H2}>Nhập thời khoá biểu</h2>
            <div className="mt-1">
              <Line className="w-72" />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <ButtonSkeleton className="w-28" />
            <ButtonSkeleton className="w-52" />
          </div>
        </div>
      </Card>
      <TimetableBody />
    </div>
  )
}

/* Route fallback */

const SECTIONS: Record<string, () => ReactNode> = {
  bank: BankSkeleton,
  bm7: Bm7Skeleton,
  counter: CounterSkeleton,
  debts: DebtSkeleton,
  fees: FinanceSettingsSkeleton,
  groups: CatalogSkeleton,
  receipts: ReceiptsSkeleton,
  reconciliation: ReconciliationSkeleton,
  registration: MonitorSkeleton,
  sections: TimetableSkeleton,
  students: StudentListSkeleton,
  terms: TermsSkeleton,
}

const DETAILS: Record<string, () => ReactNode> = {
  reconciliation: ReconciliationDetailSkeleton,
  sections: RosterSkeleton,
  students: StudentDetailSkeleton,
  terms: TermsSkeleton,
}

/** Picks the skeleton that matches a `/staff/...` path. */
export function StaffRouteSkeleton({ pathname }: { pathname: string }) {
  const [, , section, detail] = pathname.split('/')
  const Match = section ? (detail ? DETAILS : SECTIONS)[section] : StaffHomeSkeleton
  return Match ? <Match /> : <Line size="3xl" className="w-64" />
}
