import 'reflect-metadata'

process.env.REGISTRATION_REDIS_URL = 'redis://localhost:6379/5'

import { Test } from '@nestjs/testing'
import type { INestApplication } from '@nestjs/common'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import type { AddressInfo } from 'node:net'

import { AppModule } from '../src/app.module'
import { PrismaService } from '../src/prisma/prisma.service'

const PASSWORD = 'Dkhp@2026'
const bankDate = new Date('2027-01-06T02:15:00.000Z')
const sepayId = () => BigInt(88_000_000 + Math.floor(Math.random() * 1_000_000))

type ApiError = { code?: string }

describe('unmatched bank transactions (integration: Postgres dkhp_w55 + Redis DB 5)', () => {
  let app: INestApplication
  let prisma: PrismaService
  let baseUrl: string
  let cookie: string
  let csrf: string
  const transactionIds: number[] = []
  let keptId: number
  let ignoreId: number

  const send = (path: string, body?: unknown, csrfToken = true) =>
    fetch(`${baseUrl}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        'content-type': 'application/json',
        cookie,
        ...(csrfToken ? { 'x-csrf-token': csrf } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile()
    app = moduleRef.createNestApplication()
    app.setGlobalPrefix('api')
    await app.init()
    await app.listen(0)
    const address = (app.getHttpServer() as { address(): AddressInfo | null }).address()
    baseUrl = `http://127.0.0.1:${address?.port ?? 3001}/api`
    prisma = app.get(PrismaService)

    const login = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'tv.lan', password: PASSWORD }),
    })
    expect(login.status).toBe(200)
    const cookies = (login.headers.get('set-cookie') ?? '').split(/,\s*/)
    const session = cookies.find((part) => part.startsWith('dkhp_session='))!.split(';')[0]!
    const token = cookies.find((part) => part.startsWith('dkhp_csrf='))!.split(';')[0]!
    cookie = `${session}; ${token}`
    csrf = decodeURIComponent(token.split('=')[1]!)

    const transaction = async (content: string, amount: bigint) => {
      const row = await prisma.bankTransaction.create({
        data: {
          sepayId: sepayId(),
          gateway: 'MBBank',
          accountNumber: '1234567890',
          transactionDate: bankDate,
          code: null,
          content,
          amount,
          status: 'UNMATCHED',
          rawPayload: { gateway: 'MBBank', transferType: 'in', content },
        },
      })
      transactionIds.push(row.id)
      return row.id
    }
    keptId = await transaction('chuyen khoan hoc phi', 1_000_000n)
    ignoreId = await transaction('ung ho quy', 200_000n)
  })

  afterAll(async () => {
    await prisma.$executeRawUnsafe('ALTER TABLE audit_log DISABLE TRIGGER audit_log_append_only')
    try {
      await prisma.auditLog.deleteMany({
        where: { entityType: 'BankTransaction', entityId: { in: transactionIds.map(String) } },
      })
    } finally {
      await prisma.$executeRawUnsafe('ALTER TABLE audit_log ENABLE TRIGGER audit_log_append_only')
    }
    await prisma.bankTransaction.deleteMany({ where: { id: { in: transactionIds } } })
    await app.close()
  })

  it('D.4.4: list, count, tabs and detail expose the raw SePay payload', async () => {
    const unmatched = await send('/bank-transactions?status=UNMATCHED')
    expect(unmatched.status).toBe(200)
    const body = (await unmatched.json()) as {
      items: { id: number; status: string }[]
      unmatchedCount: number
    }
    expect(body.unmatchedCount).toBeGreaterThanOrEqual(2)
    expect(body.items.some((row) => row.id === keptId)).toBe(true)
    expect(body.items.every((row) => row.status === 'UNMATCHED')).toBe(true)

    const count = (await (await send('/bank-transactions/count')).json()) as {
      unmatchedCount: number
    }
    expect(count.unmatchedCount).toBeGreaterThanOrEqual(2)

    const detail = (await (await send(`/bank-transactions/${keptId}`)).json()) as {
      rawPayload: { transferType: string }
      history: unknown[]
    }
    expect(detail.rawPayload.transferType).toBe('in')
    expect(detail.history).toEqual([])
  })

  it('NFR-08: dismissal requires a CSRF token', async () => {
    const response = await send(
      `/bank-transactions/${ignoreId}/ignore`,
      { reason: 'Khong phai hoc phi' },
      false,
    )
    expect(response.status).toBe(403)
    expect(((await response.json()) as ApiError).code).toBe('CSRF_REQUIRED')
  })

  it('ADR-0036: a transfer cannot be attached to a student by hand', async () => {
    const response = await send(`/bank-transactions/${keptId}/assign`, {
      studentCode: '24520001',
      termCode: '20261',
    })
    expect(response.status).toBe(404)
    const row = await prisma.bankTransaction.findUniqueOrThrow({ where: { id: keptId } })
    expect(row.status).toBe('UNMATCHED')
    expect(await prisma.receipt.count({ where: { bankTransactionId: keptId } })).toBe(0)
  })

  it('TT-07: dismissal requires a reason and writes an audit entry', async () => {
    const missing = await send(`/bank-transactions/${ignoreId}/ignore`, {})
    expect(missing.status).toBe(400)
    expect(((await missing.json()) as ApiError).code).toBe('IGNORE_REASON_REQUIRED')

    const response = await send(`/bank-transactions/${ignoreId}/ignore`, {
      reason: 'Khong phai hoc phi',
    })
    expect(response.status).toBe(201)
    const dismissed = (await response.json()) as { status: string; ignoreReason: string }
    expect(dismissed.status).toBe('IGNORED')
    expect(dismissed.ignoreReason).toBe('Khong phai hoc phi')
    const row = await prisma.bankTransaction.findUniqueOrThrow({ where: { id: ignoreId } })
    expect(row.status).toBe('IGNORED')
    expect(row.ignoreReason).toBe('Khong phai hoc phi')

    const logs = await prisma.auditLog.findMany({
      where: { entityType: 'BankTransaction', entityId: String(ignoreId) },
    })
    expect(logs).toHaveLength(1)
    expect(logs[0]!.action).toBe('BANK_TRANSACTION_IGNORED')
    expect(logs[0]!.payload).toMatchObject({ after: { reason: 'Khong phai hoc phi' } })

    const again = await send(`/bank-transactions/${ignoreId}/ignore`, { reason: 'Lan hai' })
    expect(again.status).toBe(409)
    expect(((await again.json()) as ApiError).code).toBe('TRANSACTION_ALREADY_PROCESSED')
  })

  it('D.4.4: the ignored tab lists dismissed transactions and the detail shows their history', async () => {
    const ignored = (await (await send('/bank-transactions?status=IGNORED')).json()) as {
      items: { id: number }[]
    }
    expect(ignored.items.some((row) => row.id === ignoreId)).toBe(true)

    const all = (await (await send('/bank-transactions?status=ALL')).json()) as {
      items: { id: number }[]
    }
    expect(all.items.some((row) => row.id === keptId)).toBe(true)
    expect(all.items.some((row) => row.id === ignoreId)).toBe(true)

    const detail = (await (await send(`/bank-transactions/${ignoreId}`)).json()) as {
      history: { action: string; actorName: string | null }[]
    }
    expect(detail.history).toHaveLength(1)
    expect(detail.history[0]!.action).toBe('BANK_TRANSACTION_IGNORED')
    expect(detail.history[0]!.actorName).not.toBeNull()
  })
})
