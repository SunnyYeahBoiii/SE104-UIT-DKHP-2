'use client'

import { useEffect, useState } from 'react'
import { Printer } from 'lucide-react'
import { useSearchParams } from 'next/navigation'

import { ScheduleSkeleton } from '@/components/skeletons/student'
import { CustomDropdown } from '@/components/dropdown'
import { Button, Card, chipClass, LoadError } from '@/components/ui'
import { api } from '@/lib/auth'
import { DAY_LABELS } from '@/lib/registration'
import { SLOT_TIMES, dayDate, sessionTime, type StudentTimetable } from '@/lib/schedule'

const DAYS = [2, 3, 4, 5, 6, 7, 8] as const
const SLOTS = Array.from({ length: 10 }, (_, index) => index + 1)

type Meeting = StudentTimetable['meetings'][number]
type Block = { start: number; end: number; meetings: Meeting[] }

/** One cell per run of slots; sessions that overlap share the cell, so rowSpans never collide. */
function dayBlocks(meetings: Meeting[]): Block[] {
  const blocks: Block[] = []
  for (const meeting of [...meetings].sort((a, b) => a.startSlot - b.startSlot)) {
    const last = blocks.at(-1)
    if (last && meeting.startSlot <= last.end) {
      last.end = Math.max(last.end, meeting.endSlot)
      last.meetings.push(meeting)
    } else {
      blocks.push({ start: meeting.startSlot, end: meeting.endSlot, meetings: [meeting] })
    }
  }
  return blocks
}

/** `2027-02-15` → `15/02` */
const shortDate = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`

type Scope = 'current' | 'registering'

export function StudentSchedule() {
  const requested = useSearchParams().get('scope')
  const [scope, setScope] = useState<Scope>(requested === 'registering' ? 'registering' : 'current')
  const [data, setData] = useState<StudentTimetable | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [week, setWeek] = useState(1)
  const [day, setDay] = useState<number>(2)

  useEffect(() => {
    let active = true
    void api<StudentTimetable>(`/registration/timetable?scope=${scope}`)
      .then((response) => {
        if (!active) return
        setData(response)
        setError(null)
        setWeek(1)
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Không tải được lịch học.')
      })
    return () => {
      active = false
    }
  }, [scope])

  if (error) return <LoadError>{error}</LoadError>
  if (!data) return <ScheduleSkeleton />
  if (!data.term)
    return (
      <Card>
        <p className="text-sm text-muted">Chưa có học kỳ để hiển thị lịch học.</p>
      </Card>
    )

  const startDate = data.term.startDate
  const selectedDate = dayDate(startDate, week, day)
  const weekDays = DAYS.map((value) => ({ value, date: dayDate(startDate, week, value) }))
  const inWeek = (dayOfWeek: number, date: string) =>
    data.meetings.filter(
      (meeting) => meeting.dayOfWeek === dayOfWeek && meeting.dates.includes(date),
    )
  const blocksByDay = new Map(
    weekDays.map(({ value, date }) => [value, dayBlocks(inWeek(value, date))]),
  )
  const daySessions = inWeek(day, selectedDate).sort((a, b) => a.startSlot - b.startSlot)

  return (
    <div className="space-y-4 pb-8">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-ink md:text-3xl">Lịch học</h1>
          <p className="mt-1 text-sm text-muted">
            {data.term.name} · <span className="font-mono">{data.term.code}</span>
          </p>
        </div>
        <Button variant="secondary" data-testid="print-timetable" onClick={() => window.print()}>
          <Printer size={16} /> Xuất thời khoá biểu
        </Button>
      </header>

      <div
        className="print-hide grid grid-cols-[auto_auto] gap-2 md:flex"
        role="group"
        aria-label="Chọn học kỳ"
      >
        <button
          type="button"
          aria-pressed={scope === 'current'}
          onClick={() => setScope('current')}
          className={chipClass(scope === 'current')}
        >
          Học kỳ đang học
        </button>
        <button
          type="button"
          aria-pressed={scope === 'registering'}
          onClick={() => setScope('registering')}
          className={chipClass(scope === 'registering')}
        >
          Học kỳ đang đăng ký
        </button>
      </div>

      <Card>
        <div className="print-hide flex items-center justify-between gap-3 md:justify-start">
          <label className="text-sm font-medium text-ink" htmlFor="week-select">
            Tuần học
          </label>
          <CustomDropdown
            id="week-select"
            value={week}
            onValueChange={(value) => setWeek(Number(value))}
            className="max-w-40"
          >
            {Array.from({ length: data.term.weekCount }, (_, index) => index + 1).map((value) => (
              <option key={value} value={value}>
                Tuần {value}
              </option>
            ))}
          </CustomDropdown>
        </div>

        <div
          className="print-hide mt-3 grid grid-cols-7 gap-1 md:hidden"
          role="tablist"
          aria-label="Ngày trong tuần"
        >
          {weekDays.map(({ value, date }) => {
            const count = inWeek(value, date).length
            return (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={day === value}
                aria-label={`${DAY_LABELS[value]} ${shortDate(date)}${count ? `, ${count} buổi` : ''}`}
                onClick={() => setDay(value)}
                className={`min-h-14 rounded-sm border text-sm font-medium ${day === value ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-line bg-surface text-muted'}`}
              >
                {DAY_LABELS[value]}
                <span className="tabular block text-xs font-normal">{date.slice(8, 10)}</span>
                <span
                  className={`mx-auto mt-0.5 block size-1.5 rounded-full ${count ? 'bg-brand-500' : 'bg-transparent'}`}
                />
              </button>
            )
          })}
        </div>

        <ul data-testid="mobile-sessions" className="mt-4 space-y-2 md:hidden">
          {daySessions.length === 0 ? (
            <li className="rounded-sm bg-neutral-50 p-4 text-sm text-muted">
              {DAY_LABELS[day]} · {shortDate(selectedDate)}: không có buổi học nào.
            </li>
          ) : (
            daySessions.map((meeting) => (
              <li
                key={meeting.id}
                data-testid={`session-${meeting.sectionCode}`}
                className="rounded-sm border border-l-4 border-brand-300 border-l-brand-600 bg-brand-50 p-3 dark:border-brand-700 dark:border-l-brand-400 dark:bg-brand-950"
              >
                <p className="tabular text-base font-bold text-ink">{sessionTime(meeting)}</p>
                <p className="mt-1 font-mono text-sm font-semibold text-brand-700 dark:text-brand-300">
                  {meeting.courseCode} · {meeting.sectionCode}
                </p>
                <p className="mt-1 text-sm text-ink">{meeting.courseName}</p>
                <p className="tabular mt-1 text-xs text-muted">
                  Tiết {meeting.startSlot}–{meeting.endSlot} · {meeting.room || 'Chưa xếp phòng'}
                </p>
                <p className="mt-1 text-xs text-muted">
                  {meeting.lecturer ?? 'Chưa phân công'} ·{' '}
                  {meeting.courseType === 'THEORY' ? 'LT' : 'TH'}
                </p>
              </li>
            ))
          )}
        </ul>

        <div className="print-area mt-4 hidden overflow-x-auto md:block">
          <h2 className="mb-3 text-base font-semibold text-ink">
            BB02 · Thời khoá biểu tuần {week} · {data.term.name}
          </h2>
          <table data-testid="week-grid" className="w-full table-fixed border-collapse">
            <thead>
              <tr>
                <th
                  scope="col"
                  className="w-11 border border-line bg-page px-1 py-2 text-xs font-semibold text-muted lg:w-16"
                >
                  Tiết
                </th>
                {weekDays.map(({ value, date }) => (
                  <th
                    key={value}
                    scope="col"
                    className={`border border-line px-1 py-2 text-center text-xs font-semibold ${date === data.today ? 'bg-brand-50 text-brand-700 dark:bg-brand-950 dark:text-brand-300' : 'bg-page text-muted'}`}
                  >
                    {DAY_LABELS[value]}
                    <span className="tabular mt-0.5 block font-normal">{shortDate(date)}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {SLOTS.map((slot) => (
                <tr key={slot}>
                  <th
                    scope="row"
                    className="tabular border border-line bg-page px-1 py-1 text-xs font-medium text-muted"
                  >
                    {slot}
                    <span className="hidden font-normal lg:block">
                      {SLOT_TIMES[slot]?.split('–')[0]}
                    </span>
                  </th>
                  {weekDays.map(({ value, date }) => {
                    const blocks = blocksByDay.get(value) ?? []
                    if (blocks.some((item) => item.start < slot && slot <= item.end)) return null
                    const block = blocks.find((item) => item.start === slot)
                    return (
                      <td
                        key={value}
                        rowSpan={block ? block.end - block.start + 1 : undefined}
                        className={`h-9 p-1.5 align-top text-xs lg:h-12 lg:p-2 ${block ? 'divide-y divide-brand-600 border-2 border-l-4 border-brand-600 bg-brand-100 dark:divide-brand-400 dark:border-brand-400 dark:bg-brand-900' : 'border border-line'} ${date === data.today && !block ? 'bg-brand-50/40 dark:bg-brand-950/40' : ''}`}
                      >
                        {block?.meetings.map((meeting) => (
                          <div
                            key={meeting.id}
                            data-testid={`grid-${meeting.sectionCode}`}
                            className="py-1 wrap-anywhere text-brand-950 first:pt-0 last:pb-0 dark:text-white"
                          >
                            <span className="tabular block font-bold">{sessionTime(meeting)}</span>
                            <span className="block font-mono font-semibold">
                              {meeting.sectionCode}
                            </span>
                            <span className="block lg:text-sm">{meeting.courseName}</span>
                            <span className="tabular block">
                              Tiết {meeting.startSlot}-{meeting.endSlot}
                              {meeting.room ? ` · ${meeting.room}` : ''}
                            </span>
                          </div>
                        ))}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {data.unscheduled.length > 0 ? (
          <section data-testid="unscheduled" className="mt-5 rounded-sm bg-neutral-50 p-3">
            <h2 className="text-sm font-semibold text-ink">Không có lịch cố định</h2>
            <ul className="mt-2 space-y-1">
              {data.unscheduled.map((item) => (
                <li key={item.sectionId} className="text-sm text-muted">
                  <span className="font-mono">{item.sectionCode}</span> · {item.courseName} ·{' '}
                  {item.practiceMode === 'SELF_SCHEDULED'
                    ? 'Giảng viên và sinh viên tự hẹn lịch'
                    : 'Chưa có buổi học'}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </Card>
    </div>
  )
}
