import 'reflect-metadata'
import { HttpException } from '@nestjs/common'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import ExcelJS from 'exceljs'
import { TuitionExtensionsService } from '../src/academics/tuition-extensions.service'
import { AcademicsService } from '../src/academics/academics.service'
import { PrismaService } from '../src/prisma/prisma.service'
import { FinanceReportService } from '../src/finance/finance-report.service'
import { bm7Excel } from '../src/finance/finance-excel'
import { studentDeadlines } from '../src/academics/effective-deadline'
import { PaymentService } from '../src/payments/payment.service'
import { TuitionService } from '../src/tuition/tuition.service'
import { ReceivingAccountService } from '../src/finance/receiving-account.service'
import { formatVnDateTime } from '../src/academics/term-policy'

import { workbook } from './fixtures/extension-workbook'
async function rejectsWith(command: Promise<unknown>, code: string) {
  const failure = await command.catch((error: unknown) => error)
  expect(failure).toBeInstanceOf(HttpException)
  expect((failure as HttpException).getResponse()).toMatchObject({ code })
}

describe('ADR-0022: deadlines, atomic imports and effective BM7 dates', () => {
  const db = new PrismaService()
  const clock = { now: () => new Date('2026-11-01T00:00:00Z') }
  const extensions = new TuitionExtensionsService(db, clock)
  const finance = new FinanceReportService(db, clock)
  const academics = new AcademicsService(db, clock)
  const actor = { userId: 0 }
  const code = '20261'
  const dates = [1, 2, 3].map((n) => new Date(`2026-11-0${n}T10:00:00Z`))
  const a = '24520011',
    b = '24520001',
    c = '24520002'
  let termId: number
  let owned = false
  beforeAll(async () => {
    await db.onModuleInit()
    actor.userId = (await db.user.findUniqueOrThrow({ where: { username: 'pdt.hang' } })).id
    termId = (await db.term.findUniqueOrThrow({ where: { termCode: code } })).id
    await db.tuitionExtensionRound.createMany({
      data: dates.map((deadline, i) => ({ termId, deadline, roundNo: i + 1 })),
    })
    owned = true
  })
  afterAll(async () => {
    if (owned) await db.tuitionExtensionRound.deleteMany({ where: { termId } })
    await db.onModuleDestroy()
  })
  it('requires a strictly increasing sequence of 0–3 deadlines and freezes all dates on registration', async () => {
    const future = await db.term.findUniqueOrThrow({ where: { termCode: '20263' } })
    const tuitionDeadline = future.tuitionDeadline.toISOString()
    const later = new Date(+future.tuitionDeadline + 86400000).toISOString()
    const configure = (deadlines: string[]) =>
      extensions.configure('20263', { tuitionDeadline, deadlines }, actor)
    expect(await db.tuitionExtensionRound.count({ where: { termId: future.id } })).toBe(0)
    try {
      for (const list of [[tuitionDeadline], [later, later], [later, later, later, later], ['bad']])
        await rejectsWith(configure(list), 'INVALID_DEADLINES')
      expect(await configure([])).toEqual({ confirmed: true })
      expect(await configure([later])).toEqual({ confirmed: true })
      await rejectsWith(extensions.open('20263', 1, actor), 'EXTENSION_UNAVAILABLE')
      const summer = (await academics.list()).terms.find((t) => t.code === '20263')!
      const changed = await academics.updateMilestones(
        '20263',
        { ...summer.milestones, tuitionDeadline: new Date(+future.tuitionDeadline + 60000) },
        actor,
      )
      expect(changed.deadlinesConfirmed).toBe(false)
      await rejectsWith(configure([]), 'STALE_DEADLINE')
      const open = (await academics.list()).terms.find((t) => t.code === '20262')!
      expect(open.editable.tuitionDeadline).toBe(false)
      await rejectsWith(
        extensions.configure(
          open.code,
          { tuitionDeadline: open.milestones.tuitionDeadline, deadlines: [] },
          actor,
        ),
        'DEADLINES_LOCKED',
      )
      await rejectsWith(
        academics.updateMilestones(
          open.code,
          { ...open.milestones, tuitionDeadline: '2027-03-01T10:00:00Z' },
          actor,
        ),
        'MILESTONE_LOCKED',
      )
    } finally {
      await db.tuitionExtensionRound.deleteMany({ where: { termId: future.id } })
      await db.term.update({
        where: { id: future.id },
        data: {
          deadlinesConfirmedAt: future.deadlinesConfirmedAt,
          tuitionDeadline: future.tuitionDeadline,
        },
      })
    }
  })
  it('rejects invalid rows together, serializes confirmations, locks earlier rounds and restores the previous deadline', async () => {
    const open = (n: number) => extensions.open(code, n, actor)
    const upload = (n: number, file: Awaited<ReturnType<typeof workbook>>, token?: string) =>
      extensions.upload(code, n, file, actor, token)
    const members = async (n: number) =>
      db.tuitionExtensionMember.count({ where: { termId, roundNo: n } })
    const student = await db.student.findUniqueOrThrow({ where: { studentCode: a } })
    const effective = async () => (await studentDeadlines(db, student.id)).get(termId)
    const before = await finance.overview(code)
    await rejectsWith(open(2), 'ROUND_ORDER')
    await open(1)
    await rejectsWith(open(2), 'ROUND_EMPTY')
    const file = await workbook(Number(a), b)
    const first = await upload(1, file)
    expect(first.added).toEqual([a, b])
    expect(await members(1)).toBe(0)
    await rejectsWith(upload(1, await workbook(c), first.token), 'STALE_PREVIEW')
    const both = await Promise.allSettled([
      upload(1, file, first.token),
      upload(1, file, first.token),
    ])
    expect(both.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    expect(await members(1)).toBe(2)
    await rejectsWith(upload(1, await workbook()), 'INVALID_EXTENSION_FILE')
    await rejectsWith(upload(1, { ...file, buffer: Buffer.from('bad') }), 'INVALID_EXTENSION_FILE')
    const bad = await workbook(a, '99999999', b, b, 'abc', '')
    const error = await upload(1, bad).catch(
      (e: { response: { errors: { row: number }[] } }) => e.response,
    )
    expect('errors' in error && error.errors.map((r) => r.row)).toEqual([3, 5, 6, 7])
    expect(await members(1)).toBe(2)
    await open(2)
    await rejectsWith(upload(1, file, first.token), 'ROUND_LOCKED')
    await rejectsWith(upload(2, await workbook(a, c)), 'INVALID_EXTENSION_FILE')
    expect(await members(2)).toBe(0)
    const second = await upload(2, file)
    await upload(2, file, second.token)
    expect(await effective()).toEqual(dates[1])
    const replacement = await workbook(b)
    const preview = await upload(2, replacement)
    expect(preview.removed).toEqual([a])
    expect(preview.fallback).toBe(dates[0]!.toISOString())
    await upload(2, replacement, preview.token)
    expect(await effective()).toEqual(dates[0])
    await open(3)
    await rejectsWith(upload(3, file), 'INVALID_EXTENSION_FILE')
    const third = await upload(3, replacement)
    await upload(3, replacement, third.token)
    await rejectsWith(open(4), 'ROUND_ORDER')
    const report = await finance.bm7({ termCode: code }, 'Test')
    const deadline = dates[0]!.toISOString()
    expect(report.rows.find((r) => r.studentCode === a)?.tuitionDeadline).toBe(deadline)
    expect(report.term.tuitionDeadline).toBe('2026-10-31T10:00:00.000Z')
    const exportBook = new ExcelJS.Workbook()
    await exportBook.xlsx.load((await bm7Excel(report)) as never)
    expect(exportBook.worksheets[0]!.getCell('J6').text).toBe(formatVnDateTime(dates[0]!))
    expect((await finance.overview(code)).stats.overdueCount).toBe(before.stats.overdueCount - 1)
    expect((await finance.debt(a, code)).selected?.tuitionDeadline).toBe(deadline)
    const tuition = new TuitionService(db, new ReceivingAccountService(db))
    const counter = await new PaymentService(db, tuition).studentForCounter(a)
    expect(counter.debts.find((d) => d.code === code)?.tuitionDeadline).toBe(deadline)
    expect((await tuition.overview(student.userId, code)).selected?.tuitionDeadline).toBe(deadline)
    expect(
      await db.auditLog.count({ where: { action: 'term.import_extension', entityId: code } }),
    ).toBeGreaterThanOrEqual(4)
  }, 45000)
})
