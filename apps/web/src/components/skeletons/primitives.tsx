'use client'

import type { ReactNode } from 'react'

import { Skeleton } from '@/components/ui'

/** Line box and bar height per text size, so a bar takes exactly the room its text will take. */
const LINE = {
  xs: ['h-4', 'h-2.5'],
  sm: ['h-5', 'h-3'],
  base: ['h-6', 'h-3.5'],
  lg: ['h-7', 'h-4'],
  xl: ['h-7', 'h-5'],
  '2xl': ['h-8', 'h-6'],
  '3xl': ['h-9', 'h-7'],
} as const

export function Line({
  size = 'sm',
  className = 'w-24',
}: {
  size?: keyof typeof LINE
  className?: string
}) {
  const [box, bar] = LINE[size]
  return (
    <span aria-hidden="true" className={`flex max-w-full items-center ${box}`}>
      <Skeleton className={`max-w-full rounded-sm ${bar} ${className}`} />
    </span>
  )
}

/** Wraps a loading area: announced once to screen readers, inert for the pointer. */
export function LoadingRegion({
  label,
  className = '',
  children,
}: {
  label: string
  className?: string
  children: ReactNode
}) {
  return (
    <div aria-busy="true" className={`pointer-events-none ${className}`}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  )
}

export const times = (count: number) => Array.from({ length: count }, (_, index) => index)

/** Label plus control, for forms and filter bars. */
export function FieldSkeleton({
  label,
  tall = false,
  gap = 'space-y-2',
  className = '',
}: {
  label?: string
  /** `Input` is 48px high, selects and `fieldClass` controls are 44px. */
  tall?: boolean
  gap?: string
  className?: string
}) {
  return (
    <div className={`min-w-0 ${gap} ${className}`}>
      {label ? (
        <span className="block text-sm font-medium text-ink">{label}</span>
      ) : (
        <Line className="w-28" />
      )}
      <Skeleton className={`w-full rounded-sm ${tall ? 'h-12' : 'h-11'}`} />
    </div>
  )
}

export function ButtonSkeleton({ className = 'w-32' }: { className?: string }) {
  return <Skeleton className={`h-11 rounded-sm ${className}`} />
}

export type SkeletonColumn = {
  label: string
  /** Bar width in rem, close to the usual content of the column. */
  width: number
  cell?: 'title' | 'actions'
  kind?: 'text' | 'link' | 'pill' | 'button' | 'input' | 'progress'
  right?: boolean
}

const VARIATION = [1, 0.8, 0.92, 0.7, 0.86]

function CellSkeleton({ column, row }: { column: SkeletonColumn; row: number }) {
  const { kind = 'text', right } = column
  const width = `${column.width * (kind === 'text' ? VARIATION[row % VARIATION.length]! : 1)}rem`
  const align = right ? 'md:ml-auto' : ''
  if (kind === 'text' || kind === 'link')
    return (
      <span className={`flex h-5 items-center ${kind === 'link' ? 'max-lg:h-11' : ''}`}>
        <span className={`block max-w-full ${align}`} style={{ width }}>
          <Skeleton className="h-3 w-full rounded-sm" />
        </span>
      </span>
    )
  if (kind === 'progress')
    return (
      <>
        <Line className="w-14" />
        <Skeleton className="mt-1 h-1.5 w-full max-w-40 rounded-sm" />
      </>
    )
  const shape = {
    pill: 'h-6 rounded-full',
    button: 'h-11 rounded-sm',
    input: 'h-11 rounded-sm lg:h-9',
  }[kind]
  return (
    <span className={`block max-w-full ${align}`} style={{ width }}>
      <Skeleton className={`w-full ${shape}`} />
    </span>
  )
}

/** Placeholder rows for a real `.data-table` body; on mobile they stack into cards like real rows. */
export function SkeletonRows({
  columns,
  rows = 8,
  cellClass = 'px-3 py-2',
}: {
  columns: SkeletonColumn[]
  rows?: number
  cellClass?: string
}) {
  return times(rows).map((row) => (
    <tr key={row} aria-hidden="true" className="border-t border-line">
      {columns.map((column, index) => (
        <td
          key={index}
          data-cell={column.cell}
          data-label={column.cell ? undefined : column.label}
          className={cellClass}
        >
          <CellSkeleton column={column} row={row} />
        </td>
      ))}
    </tr>
  ))
}

/** Whole table with its real column titles, for places where the page has no table yet. */
export function TableSkeleton({
  columns,
  rows,
  cellClass = 'px-3 py-2',
  headClass = 'bg-neutral-50',
  minWidth,
}: {
  columns: SkeletonColumn[]
  rows?: number
  cellClass?: string
  headClass?: string
  minWidth: string
}) {
  return (
    <div className="overflow-x-auto">
      <table className={`data-table w-full border-collapse ${minWidth}`}>
        <thead className={headClass}>
          <tr>
            {columns.map((column, index) => (
              <th
                key={index}
                className={`${cellClass} text-xs font-semibold text-muted ${column.right ? 'text-right' : 'text-left'}`}
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <SkeletonRows columns={columns} rows={rows} cellClass={cellClass} />
        </tbody>
      </table>
    </div>
  )
}

/** Same box as `StatCard`; pass the label whenever it is known before the data. */
export function StatCardSkeleton({ label, detail = false }: { label?: string; detail?: boolean }) {
  return (
    <div className="metric rounded-md border border-line bg-surface p-3 shadow-sm md:p-4 xl:p-5">
      {label ? (
        <p className="text-xs font-medium text-muted md:text-sm">{label}</p>
      ) : (
        <Line size="xs" className="w-20" />
      )}
      <div className="mt-1 flex h-7 items-center xl:h-8">
        <Skeleton className="h-5 w-24 max-w-full rounded-sm xl:h-6" />
      </div>
      {detail ? (
        <div className="mt-1">
          <Line size="xs" className="w-28" />
        </div>
      ) : null}
    </div>
  )
}
