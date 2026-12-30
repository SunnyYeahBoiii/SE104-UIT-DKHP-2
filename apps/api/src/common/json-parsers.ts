import type { IncomingMessage } from 'node:http'
import type { NestExpressApplication } from '@nestjs/platform-express'

/** Timetable uploads carry the workbook as base64 inside a JSON request. */
export function configureJsonParsers(app: NestExpressApplication) {
  app.useBodyParser('json', {
    limit: '1mb',
    type: (req: IncomingMessage) =>
      req.method === 'POST' &&
      /^\/api\/timetable\/[^/?]+\/(preview|import)\/?(?:\?|$)/i.test(req.url ?? '') &&
      /^application\/json\s*(?:;|$)/i.test(req.headers['content-type'] ?? ''),
  })
  // Nest skips its default JSON parser once a custom parser is registered.
  // Already parsed requests pass through, all others keep the default 100 KB.
  app.useBodyParser('json')
}
