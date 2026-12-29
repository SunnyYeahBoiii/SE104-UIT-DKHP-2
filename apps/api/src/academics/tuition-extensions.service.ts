import { HttpException, Injectable } from '@nestjs/common'
import { createHash } from 'node:crypto'
import type { Prisma } from '../generated/prisma/client'
import { PrismaService } from '../prisma/prisma.service'
import type { Actor } from './academics.service'
import { Clock } from './clock'
import { invalidRows, readExtensionFile, type ExtensionFile } from './extension-workbook'

type Db = Prisma.TransactionClient

function reject(code: string, message: string, status = 409): never {
  throw new HttpException({ code, message }, status)
}

async function audit(
  tx: Db,
  actor: Actor,
  code: string,
  action: string,
  payload: Prisma.InputJsonObject,
) {
  await tx.auditLog.create({
    data: {
      actorId: actor.userId,
      requestId: actor.requestId,
      ip: actor.ip,
      entityType: 'Term',
      entityId: code,
      action,
      payload,
    },
  })
}

// The worker, milestone editor and both imports serialize on the same term.
export async function lockTerm(tx: Db, code: string) {
  await tx.$queryRaw`SELECT id FROM term WHERE term_code = ${code} FOR UPDATE`
}

async function plan(tx: Db, code: string) {
  const term = await tx.term.findUnique({
    where: { termCode: code },
    include: {
      extensionRounds: {
        orderBy: { roundNo: 'asc' },
        include: { _count: { select: { members: true } } },
      },
    },
  })
  if (!term) reject('TERM_NOT_FOUND', 'Không tìm thấy học kỳ.', 404)
  return term
}

function activeRounds(term: Awaited<ReturnType<typeof plan>>) {
  if (!term.deadlinesConfirmedAt || term.phase === 'PREPARATION' || term.phase === 'CLOSED')
    reject(
      'EXTENSION_UNAVAILABLE',
      'Chỉ mở hoặc nhập đợt sau khi mở đăng ký và trước khi đóng học kỳ.',
    )
  return term.extensionRounds.filter((r) => r.openedAt)
}

@Injectable()
export class TuitionExtensionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {}

  async configure(code: string, body: unknown, actor: Actor) {
    const input = body as { deadlines?: unknown; tuitionDeadline?: unknown } | null
    if (!Array.isArray(input?.deadlines) || input.deadlines.length > 3)
      reject('INVALID_DEADLINES', 'Chọn từ 0 đến 3 đợt gia hạn.', 400)
    const deadlines = input.deadlines.map((raw: unknown) => {
      if (
        typeof raw !== 'string' ||
        Number.isNaN(Date.parse(raw)) ||
        new Date(raw).toISOString() !== raw
      )
        reject('INVALID_DEADLINES', 'Hạn gia hạn không hợp lệ.', 400)
      return new Date(raw)
    })
    return this.prisma.$transaction(async (tx) => {
      await lockTerm(tx, code)
      const term = await plan(tx, code)
      if (term.phase !== 'PREPARATION')
        reject('DEADLINES_LOCKED', 'Đã mở đăng ký. Không thể sửa các hạn.')
      if (input.tuitionDeadline !== term.tuitionDeadline.toISOString())
        reject('STALE_DEADLINE', 'Hạn chung đã thay đổi. Tải lại học kỳ.')
      let previous = term.tuitionDeadline
      for (const deadline of deadlines) {
        if (deadline <= previous)
          reject('INVALID_DEADLINES', 'Các hạn gia hạn phải tăng dần sau hạn chung.', 400)
        previous = deadline
      }
      await tx.term.update({
        where: { id: term.id },
        data: { deadlinesConfirmedAt: this.clock.now() },
      })
      await tx.tuitionExtensionRound.deleteMany({ where: { termId: term.id } })
      if (deadlines.length)
        await tx.tuitionExtensionRound.createMany({
          data: deadlines.map((deadline, i) => ({ termId: term.id, roundNo: i + 1, deadline })),
        })
      await audit(tx, actor, code, 'term.confirm_deadlines', {
        common: term.tuitionDeadline.toISOString(),
        before: term.extensionRounds.map((r) => r.deadline.toISOString()),
        after: deadlines.map((d) => d.toISOString()),
      })
      return { confirmed: true }
    })
  }

  async open(code: string, roundNo: number, actor: Actor) {
    return this.prisma.$transaction(async (tx) => {
      await lockTerm(tx, code)
      const term = await plan(tx, code)
      const opened = activeRounds(term)
      const previous = opened.at(-1)
      const next = term.extensionRounds[opened.length]
      if (!next || next.roundNo !== roundNo)
        reject('ROUND_ORDER', 'Chỉ được mở đợt tiếp theo theo thứ tự đã chốt.')
      if (previous && !previous._count.members)
        reject('ROUND_EMPTY', 'Cần nhập danh sách hợp lệ cho đợt trước.')
      await tx.tuitionExtensionRound.update({
        where: { termId_roundNo: { termId: term.id, roundNo } },
        data: { openedAt: this.clock.now() },
      })
      await audit(tx, actor, code, 'term.open_extension', { roundNo })
      return { roundNo }
    })
  }

  async upload(
    code: string,
    roundNo: number,
    file: ExtensionFile | undefined,
    actor: Actor,
    confirmation?: string,
  ) {
    // Parse outside the transaction. Revalidate the same file and current roster on confirmation.
    const { rows, errors } = await readExtensionFile(file)
    return this.prisma.$transaction(
      async (tx) => {
        await lockTerm(tx, code)
        const term = await plan(tx, code)
        const opened = activeRounds(term)
        const current = opened.at(-1)
        if (!current || current.roundNo !== roundNo)
          reject('ROUND_LOCKED', 'Đợt chưa mở hoặc đã bị khóa. Tải lại học kỳ.')
        const termId = term.id
        const previous = opened.at(-2)
        const existing = await tx.tuitionExtensionMember.findMany({
          where: { termId, roundNo: { in: [roundNo, roundNo - 1] } },
          include: { student: { select: { studentCode: true } } },
        })
        const prior = new Set(
          existing.filter((r) => r.roundNo === roundNo - 1).map((r) => r.studentId),
        )
        const old = new Set(
          existing.filter((r) => r.roundNo === roundNo).map((r) => r.student.studentCode),
        )
        const students = await tx.student.findMany({
          where: { studentCode: { in: [...rows.keys()] } },
          select: { id: true, studentCode: true },
        })
        const ids = new Map(students.map((s) => [s.studentCode, s.id]))
        for (const [studentCode, row] of rows) {
          const id = ids.get(studentCode)
          if (!id) errors.push({ row, message: `MSSV ${studentCode} không tồn tại.` })
          else if (previous && !prior.has(id))
            errors.push({ row, message: `MSSV ${studentCode} chưa thuộc đợt ${previous.roundNo}.` })
        }
        if (errors.length) invalidRows(errors.sort((a, b) => a.row - b.row))
        const added = [...rows.keys()].filter((s) => !old.has(s))
        const removed = [...old].filter((s) => !rows.has(s)).sort()
        const deadline = current.deadline.toISOString()
        const fallback = (previous?.deadline ?? term.tuitionDeadline).toISOString()
        const token = createHash('sha256')
          .update(
            JSON.stringify([
              termId,
              roundNo,
              current.revision,
              deadline,
              fallback,
              [...rows.keys()],
              removed,
            ]),
          )
          .digest('hex')
        if (confirmation === undefined)
          return { added, removed, deadline, fallback, count: rows.size, token }
        if (confirmation !== token)
          reject('STALE_PREVIEW', 'Tệp hoặc danh sách đã thay đổi. Hãy xem trước lại.')
        await tx.tuitionExtensionMember.deleteMany({ where: { termId, roundNo } })
        await tx.tuitionExtensionMember.createMany({
          data: students.map((s) => ({ termId, roundNo, studentId: s.id })),
        })
        await tx.tuitionExtensionRound.update({
          where: { termId_roundNo: { termId, roundNo } },
          data: { revision: { increment: 1 } },
        })
        await audit(tx, actor, code, 'term.import_extension', {
          roundNo,
          revision: current.revision + 1,
          added,
          removed,
          deadline,
        })
        return { count: rows.size }
      },
      { timeout: 15000 },
    )
  }
}
