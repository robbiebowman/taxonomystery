import { POST } from '../src/app/api/puzzle/generate/route'
import { NextRequest } from 'next/server'

process.env.CRON_SECRET = 'test-secret'

const post = (headers: Record<string, string> = {}) =>
  POST(new NextRequest('http://localhost:3000/api/puzzle/generate', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ date: 'not-a-date' }),
  }))

describe('POST /api/puzzle/generate', () => {
  it('rejects requests without the cron secret', async () => {
    expect((await post()).status).toBe(401)
    expect((await post({ authorization: 'Bearer wrong' })).status).toBe(401)
  })

  it('accepts requests with the cron secret', async () => {
    // Invalid date is rejected by validation, proving auth passed.
    expect((await post({ authorization: 'Bearer test-secret' })).status).toBe(400)
  })
})
