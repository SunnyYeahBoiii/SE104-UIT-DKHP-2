import 'reflect-metadata'

import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { Body, Controller, Post } from '@nestjs/common'
import type { NestExpressApplication } from '@nestjs/platform-express'
import { Test } from '@nestjs/testing'

import { AllExceptionsFilter } from './all-exceptions.filter'
import { configureJsonParsers } from './json-parsers'

@Controller('timetable/:code')
class UploadProbe {
  @Post(['preview', 'import', 'sections'])
  probe(@Body('fileBase64') file: string) {
    return { length: file.length }
  }
}

describe('timetable JSON request limits', () => {
  let app: NestExpressApplication
  let url: string
  beforeAll(async () => {
    const module = await Test.createTestingModule({ controllers: [UploadProbe] }).compile()
    app = module.createNestApplication<NestExpressApplication>()
    app.setGlobalPrefix('api')
    configureJsonParsers(app)
    app.useGlobalFilters(new AllExceptionsFilter())
    await app.listen(0, '127.0.0.1')
    url = await app.getUrl()
  })
  afterAll(async () => {
    await app.close()
  })

  const overhead = JSON.stringify({ fileBase64: '' }).length
  const post = (action: string, bytes: number) =>
    fetch(`${url}/api/timetable/20263/${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ fileBase64: 'A'.repeat(bytes - overhead) }),
    })

  for (const [action, limit] of [
    ['preview', 1024 * 1024],
    ['import', 1024 * 1024],
    ['sections', 100 * 1024],
  ] as const) {
    it(`${action} accepts ${limit} bytes and rejects one extra byte`, async () => {
      const ok = await post(action, limit)
      expect(ok.status).toBe(201)
      expect(await ok.json()).toEqual({ length: limit - overhead })
      const oversized = await post(action, limit + 1)
      expect(oversized.status).toBe(413)
      expect(await oversized.json()).toMatchObject({ code: 'PAYLOAD_TOO_LARGE' })
    })
  }
})
