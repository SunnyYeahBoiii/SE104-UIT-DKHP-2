import { randomUUID } from 'node:crypto'

process.env.REGISTRATION_REDIS_URL = 'redis://localhost:6379/14'

import { HttpException } from '@nestjs/common'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'

import { RegistrationIdempotency } from '../src/registration/idempotency'

describe('idempotency keys (integration: Redis 14)', () => {
  let idempotency: RegistrationIdempotency
  const userId = 990_000_000 + Math.floor(Math.random() * 1_000_000)

  beforeAll(() => {
    idempotency = new RegistrationIdempotency()
  })
  afterAll(() => idempotency.onModuleDestroy())

  /** Fails the first run with `error`, then succeeds; returns what a retry with the same key gets. */
  async function retryAfter(scope: 'register' | 'cancel' | 'payment', error: Error) {
    const key = randomUUID()
    let runs = 0
    const work = () => {
      runs++
      return runs === 1 ? Promise.reject(error) : Promise.resolve('done')
    }
    // Not expect().rejects: it blocks the event loop that ioredis needs to answer.
    const attempt = () =>
      idempotency.run(scope, userId, key, work).catch((failure: unknown) => failure)
    expect(await attempt()).toBe(error)
    const retry = await attempt()
    return { retry, runs }
  }

  it('NFR-04: a transient failure releases the key, so the retry runs again', async () => {
    for (const scope of ['register', 'cancel'] as const)
      for (const error of [
        new Error('connection lost'),
        new HttpException({ code: 'RATE_LIMITED', message: 'Chờ một lát.' }, 429),
      ])
        expect(await retryAfter(scope, error)).toEqual({ retry: 'done', runs: 2 })
  })

  it('NFR-04: a business refusal is replayed without running again', async () => {
    const refusal = new HttpException({ code: 'FORM_FINALIZED', message: 'Phiếu đã chốt.' }, 409)
    const { retry, runs } = await retryAfter('cancel', refusal)
    expect(runs).toBe(1)
    expect((retry as HttpException).getResponse()).toMatchObject({ code: 'FORM_FINALIZED' })
  })

  it('NFR-04: a payment never runs twice, even when its first outcome is unknown', async () => {
    const { retry, runs } = await retryAfter('payment', new Error('connection lost'))
    expect(runs).toBe(1)
    expect((retry as HttpException).getStatus()).toBe(500)
  })

  it('NFR-04: a waiting duplicate takes over when the first request fails transiently', async () => {
    const key = randomUUID()
    let runs = 0
    const work = async () => {
      runs++
      const failing = runs === 1
      await new Promise((resolve) => setTimeout(resolve, 100))
      if (failing) throw new Error('connection lost')
      return 'done'
    }
    const outcomes = await Promise.allSettled([
      idempotency.run('register', userId, key, work),
      idempotency.run('register', userId, key, work),
    ])
    expect(outcomes.map((outcome) => outcome.status).sort()).toEqual(['fulfilled', 'rejected'])
    expect(runs).toBe(2)
  })
})
