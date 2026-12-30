import { createHash, createHmac } from 'node:crypto'
import { createServer, type IncomingMessage } from 'node:http'

/**
 * A tiny S3 for tests: one bucket held in memory, on a loopback port. Japa
 * starts it in-process. Playwright can run it as a `webServer`, with the API
 * given `s3StandInEnv`: `node ../app/tests/helpers/s3_stand_in.ts` (a request to
 * `/` answers 403, which Playwright counts as ready).
 *
 * It checks presigned URLs with real SigV4, so a different length, type, key or
 * method is refused as S3 would refuse it. Like S3 without list permission, a
 * missing key is a 403.
 */
const port = 4180
const bucket = 'photos-test'
const accessKeyId = 'stand-in-key'
const secretAccessKey = 'stand-in-secret'
export const s3StandInUrl = `http://127.0.0.1:${port}`

/**
 * Everything the AWS SDK reads, set so it can only reach the stand-in and never
 * finds the developer's own profile, session or config files. Empty, not absent:
 * neither `.env` nor an inherited environment then fills it in.
 */
export const s3StandInEnv = {
  PHOTOS_BUCKET: bucket,
  AWS_REGION: 'eu-west-2',
  AWS_ENDPOINT_URL_S3: s3StandInUrl,
  AWS_ACCESS_KEY_ID: accessKeyId,
  AWS_SECRET_ACCESS_KEY: secretAccessKey,
  AWS_SESSION_TOKEN: '',
  AWS_PROFILE: '',
  AWS_CONFIG_FILE: '/dev/null',
  AWS_SHARED_CREDENTIALS_FILE: '/dev/null',
  AWS_EC2_METADATA_DISABLED: 'true',
}

/** The bucket's CORS rule in infra/prod/main.tf, for the built app's origin. */
const cors = { origin: 'http://localhost:4173', method: 'PUT', header: 'content-type' }

const hmac = (key: string | Buffer, text: string) => createHmac('sha256', key).update(text).digest()

/** AWS Signature Version 4 for a presigned URL, recomputed from what actually arrived. */
function presignedUrlIsValid(request: IncomingMessage, url: URL) {
  const query = url.searchParams
  const date = query.get('X-Amz-Date') ?? ''
  const [keyId, ...scope] = (query.get('X-Amz-Credential') ?? '').split('/')
  const signedAt = Date.parse(
    date.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, '$1-$2-$3T$4:$5:$6Z')
  )
  const expiresAt = signedAt + Number(query.get('X-Amz-Expires')) * 1000
  if (keyId !== accessKeyId || !(Date.now() < expiresAt)) return false

  const signedHeaders = query.get('X-Amz-SignedHeaders') ?? ''
  const canonicalRequest = [
    request.method,
    url.pathname,
    url.search
      .slice(1)
      .split('&')
      .filter((pair) => !pair.startsWith('X-Amz-Signature='))
      .sort()
      .join('&'),
    ...signedHeaders.split(';').map((name) => `${name}:${request.headers[name] ?? ''}`),
    '',
    signedHeaders,
    'UNSIGNED-PAYLOAD',
  ].join('\n')
  const hash = createHash('sha256').update(canonicalRequest).digest('hex')
  const signingKey = scope.reduce<string | Buffer>(hmac, `AWS4${secretAccessKey}`)
  const signature = hmac(signingKey, ['AWS4-HMAC-SHA256', date, scope.join('/'), hash].join('\n'))
  return signature.toString('hex') === query.get('X-Amz-Signature')
}

export async function startS3StandIn() {
  const standIn = {
    /** Stored bytes by object key. */
    objects: new Map<string, Buffer>(),
    /** Every request that arrived, as `METHOD key`. */
    requests: [] as string[],
    /** Runs before each request; return a status to fail it with. */
    intercept: undefined as
      undefined | ((method: string) => Promise<number | void> | number | void),
    reset() {
      standIn.objects.clear()
      standIn.requests = []
      standIn.intercept = undefined
    },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  }

  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = []
    for await (const chunk of request) chunks.push(chunk)
    const url = new URL(request.url ?? '/', s3StandInUrl)
    const method = request.method ?? ''
    const reply = (status: number, body?: Buffer) => response.writeHead(status).end(body)

    const corsOrigin = request.headers.origin === cors.origin
    if (method === 'OPTIONS') {
      const asked = (request.headers['access-control-request-headers'] ?? '')
        .split(',')
        .map((name) => name.trim().toLowerCase())
        .filter(Boolean)
      const allowed =
        corsOrigin &&
        request.headers['access-control-request-method'] === cors.method &&
        asked.every((name) => name === cors.header)
      if (!allowed) return reply(403)
      response.setHeader('Access-Control-Allow-Origin', cors.origin)
      response.setHeader('Access-Control-Allow-Methods', cors.method)
      response.setHeader('Access-Control-Allow-Headers', cors.header)
      return reply(200)
    }
    if (corsOrigin && method === cors.method) {
      response.setHeader('Access-Control-Allow-Origin', cors.origin)
    }

    const prefix = `/${bucket}/`
    if (!url.pathname.startsWith(prefix)) return reply(403)
    const key = url.pathname.slice(prefix.length)
    standIn.requests.push(`${method} ${key}`)
    const failure = await standIn.intercept?.(method)
    if (failure) return reply(failure)

    // The API signs its own calls in a header; only the dummy key is checked there.
    const signed = url.searchParams.has('X-Amz-Signature')
      ? presignedUrlIsValid(request, url)
      : request.headers.authorization?.includes(`Credential=${accessKeyId}/`)
    if (!signed) return reply(403)

    if (method === 'PUT') {
      standIn.objects.set(key, Buffer.concat(chunks))
      return reply(200)
    }
    if (method === 'DELETE') {
      standIn.objects.delete(key)
      return reply(204)
    }
    const object = standIn.objects.get(key)
    if (!object) return reply(403)
    response.setHeader('Content-Type', 'image/jpeg')
    response.setHeader('Content-Length', object.length)
    return reply(200, method === 'HEAD' ? undefined : object)
  })

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', resolve)
  })
  return standIn
}

if (import.meta.main) await startS3StandIn()
