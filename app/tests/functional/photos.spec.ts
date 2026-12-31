import { test } from '@japa/runner'
import type { ApiClient } from '@japa/api-client'
import { Types } from 'mongoose'
import { Logger } from '@adonisjs/core/logger'
import { Tank } from '#models/tank'
import { User } from '#models/user'
import { WaterChange } from '#models/water_change'
import { photos } from '#services/photo_service'
import { createLoggedInUser, tokenCookie, unauthorized } from '../helpers/auth.js'
import { s3StandInEnv, s3StandInUrl, startS3StandIn } from '../helpers/s3_stand_in.js'

const jpeg = Buffer.from('not really a jpeg')
const missingKey = (tankId: string) => `tanks/${tankId}/00000000-0000-4000-8000-000000000000.jpg`

test.group('Photos', (group) => {
  let s3: Awaited<ReturnType<typeof startS3StandIn>>
  let userId: Types.ObjectId
  let cookie: string
  let tankId: string
  let url: string

  group.setup(async () => {
    s3 = await startS3StandIn()
    return () => s3.close()
  })

  group.each.setup(async (t) => {
    s3.reset()
    await User.deleteMany({})
    await Tank.deleteMany({})
    await WaterChange.deleteMany({})
    const keeper = await createLoggedInUser(t.context.client, 'keeper@example.com')
    userId = keeper.user._id
    cookie = tokenCookie(keeper.login)
    const tank = await Tank.create({ name: 'Nano', volumeLitres: 30, userId })
    tankId = tank.id
    url = `/api/v1/tanks/${tankId}/photo`
    return () => {
      photos.bucket = s3StandInEnv.PHOTOS_BUCKET
    }
  })

  const requestUpload = (client: ApiClient, body: object) =>
    client.post(url).header('cookie', cookie).json(body)
  const confirm = (client: ApiClient, key: unknown) =>
    client.put(url).header('cookie', cookie).json({ key })
  const remove = (client: ApiClient) => client.delete(url).header('cookie', cookie)
  const readPhotoUrl = async (client: ApiClient) => {
    const response = await client.get(`/api/v1/tanks/${tankId}`).header('cookie', cookie)
    return response.body().photoUrl
  }
  const storedKey = async (id = tankId) => {
    const tank = await Tank.findById(id)
    return tank?.photoKey
  }

  /** What the browser does: ask for a URL, then send it the bytes. */
  async function upload(client: ApiClient, bytes = jpeg): Promise<string> {
    const asked = await requestUpload(client, { contentType: 'image/jpeg', size: bytes.length })
    asked.assertStatus(200)
    const sent = await fetch(asked.body().uploadUrl, {
      method: 'PUT',
      headers: { 'content-type': 'image/jpeg' },
      body: new Uint8Array(bytes),
    })
    if (!sent.ok) throw new Error(`upload failed: ${sent.status}`)
    return asked.body().key
  }

  async function addPhoto(client: ApiClient, bytes = jpeg): Promise<string> {
    const key = await upload(client, bytes)
    const confirmed = await confirm(client, key)
    confirmed.assertStatus(200)
    return key
  }

  test('uploads, confirms and reads back a Photo', async ({ client, assert }) => {
    const key = await upload(client)
    assert.match(key, new RegExp(`^tanks/${tankId}/[0-9a-f-]{36}\\.jpg$`))
    assert.isNull(await readPhotoUrl(client))

    const confirmed = await confirm(client, key)
    confirmed.assertStatus(200)
    assert.deepEqual(Object.keys(confirmed.body()), ['photoUrl'])

    const list = await client.get('/api/v1/tanks').header('cookie', cookie)
    const urls = [confirmed.body().photoUrl, list.body()[0].photoUrl, await readPhotoUrl(client)]
    for (const photoUrl of urls) {
      const image = await fetch(photoUrl)
      assert.equal(image.status, 200)
      assert.deepEqual(Buffer.from(await image.arrayBuffer()), jpeg)
      assert.equal(new URL(photoUrl).searchParams.get('X-Amz-Expires'), '3600')
    }
  })

  test('the upload URL signs the size and type for 5 minutes, with no checksum', async ({
    client,
    assert,
  }) => {
    const asked = await requestUpload(client, { contentType: 'image/jpeg', size: jpeg.length })
    asked.assertStatus(200)
    assert.deepEqual(Object.keys(asked.body()).sort(), ['key', 'uploadUrl'])
    const uploadUrl = new URL(asked.body().uploadUrl)
    assert.equal(uploadUrl.origin, s3StandInUrl)
    assert.equal(uploadUrl.searchParams.get('X-Amz-Expires'), '300')
    assert.equal(
      uploadUrl.searchParams.get('X-Amz-SignedHeaders'),
      'content-length;content-type;host'
    )
    assert.notMatch(uploadUrl.search, /checksum/i)

    const put = async (type: string, body: string) => {
      const sent = await fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'content-type': type },
        body,
      })
      return sent.status
    }
    assert.equal(await put('image/jpeg', 'x'.repeat(jpeg.length + 1)), 403)
    assert.equal(await put('text/html', 'x'.repeat(jpeg.length)), 403)
    assert.equal(s3.objects.size, 0)
    assert.equal(await put('image/jpeg', 'x'.repeat(jpeg.length)), 200)
  })

  test('accepts JPEG from 1 byte to 10 MB only, naming the bad field', async ({
    client,
    assert,
  }) => {
    for (const size of [1, 10_485_760]) {
      const response = await requestUpload(client, { contentType: 'image/jpeg', size })
      response.assertStatus(200)
    }
    for (const [body, field] of [
      [{ contentType: 'image/png', size: 5 }, 'contentType'],
      [{ contentType: 'image/heic', size: 5 }, 'contentType'],
      [{ size: 5 }, 'contentType'],
      [{ contentType: 'image/jpeg' }, 'size'],
      [{ contentType: 'image/jpeg', size: 0 }, 'size'],
      [{ contentType: 'image/jpeg', size: 1.5 }, 'size'],
      [{ contentType: 'image/jpeg', size: '5' }, 'size'],
      [{ contentType: 'image/jpeg', size: 10_485_761 }, 'size'],
    ] as const) {
      const response = await requestUpload(client, body)
      response.assertStatus(400)
      assert.deepEqual(
        response.body().errors.map((error: { field: string }) => error.field),
        [field]
      )
    }
  })

  test("rejects a key that is not this Tank's own", async ({ client, assert }) => {
    const current = await addPhoto(client)
    const other = await Tank.create({ name: 'Other', volumeLitres: 10, userId })
    const theirKey = missingKey(other.id)
    s3.objects.set(theirKey, jpeg)
    s3.requests = []

    for (const key of [
      theirKey,
      `${current}/../../${other.id}/x.jpg`,
      `${current}\n`,
      `/${current}`,
      `tanks/${tankId}/photo`,
      '',
      undefined,
      { $ne: null },
    ]) {
      const response = await confirm(client, key)
      response.assertStatus(400)
      assert.equal(response.body().errors[0].field, 'key')
    }
    assert.deepEqual(s3.requests, [])
    assert.equal(await storedKey(), current)
  })

  test('confirming an upload that never arrived is a 422 and changes nothing', async ({
    client,
    assert,
  }) => {
    const current = await addPhoto(client)
    // S3 without list permission says 403; with it, 404.
    for (const status of [undefined, 404]) {
      s3.intercept = () => status
      const response = await confirm(client, missingKey(tankId))
      response.assertStatus(422)
      response.assertBody({ message: 'The upload did not arrive' })
    }
    assert.equal(await storedKey(), current)
    assert.deepEqual([...s3.objects.keys()], [current])
  })

  test('storage being down during a confirm is a 500, not a missing upload', async ({
    client,
    assert,
  }) => {
    const key = await upload(client)
    s3.intercept = () => 500
    const response = await confirm(client, key)
    response.assertStatus(500)
    s3.intercept = undefined
    assert.isNull(await readPhotoUrl(client))
  })

  test('replacing a Photo deletes the old object; confirming again deletes nothing', async ({
    client,
    assert,
  }) => {
    await addPhoto(client)
    const replacement = await addPhoto(client, Buffer.from('second'))
    assert.deepEqual([...s3.objects.keys()], [replacement])

    s3.requests = []
    const again = await confirm(client, replacement)
    again.assertStatus(200)
    assert.deepEqual(s3.requests, [])
    const image = await fetch(again.body().photoUrl)
    assert.equal(await image.text(), 'second')
  })

  test('a failed delete of the old object still leaves the new Photo', async ({
    client,
    assert,
  }) => {
    await addPhoto(client)
    const replacement = await upload(client)
    s3.intercept = (method) => (method === 'DELETE' ? 500 : undefined)
    const response = await confirm(client, replacement)
    response.assertStatus(200)
    assert.equal(await storedKey(), replacement)
  })

  test('a Tank deleted during a confirm is a 404 and takes the new object with it', async ({
    client,
    assert,
  }) => {
    const key = await upload(client)
    s3.intercept = async (method) => {
      if (method === 'HEAD') await Tank.deleteOne({ _id: tankId })
    }
    const response = await confirm(client, key)
    response.assertStatus(404)
    assert.equal(s3.objects.size, 0)
  })

  test('removes a Photo, and removing again is still a 204', async ({ client, assert }) => {
    const key = await addPhoto(client)
    const removed = await remove(client)
    removed.assertStatus(204)
    assert.equal(s3.objects.size, 0)
    assert.isNull(await readPhotoUrl(client))

    const again = await remove(client)
    again.assertStatus(204)
    assert.equal(s3.requests.filter((request) => request === `DELETE ${key}`).length, 1)
  })

  test('a storage failure while removing is still a 204 with no Photo', async ({
    client,
    assert,
  }) => {
    await addPhoto(client)
    s3.intercept = () => 500
    const response = await remove(client)
    response.assertStatus(204)
    assert.isNull(await readPhotoUrl(client))
  })

  test('photoKey is in no response and cannot be set', async ({ client, assert }) => {
    const key = await addPhoto(client)
    const tankUrl = `/api/v1/tanks/${tankId}`
    const forged = await client
      .patch(tankUrl)
      .header('cookie', cookie)
      .json({ photoKey: missingKey(tankId) })
    forged.assertStatus(400)
    assert.equal(forged.body().errors[0].field, 'photoKey')

    const created = await client
      .post('/api/v1/tanks')
      .header('cookie', cookie)
      .json({ name: 'Forged', volumeLitres: 10, photoKey: key })
    created.assertStatus(201)
    assert.isUndefined(await storedKey(created.body()._id))

    const responses = [
      created,
      await client.patch(tankUrl).header('cookie', cookie).json({ name: 'Renamed' }),
      await client.get(tankUrl).header('cookie', cookie),
      await client.get('/api/v1/tanks').header('cookie', cookie),
      await confirm(client, key),
    ]
    for (const response of responses) assert.notInclude(response.text(), 'photoKey')
    assert.equal(await storedKey(), key)
  })

  test('deleting a Tank deletes its Photo first, and a failure there keeps everything', async ({
    client,
    assert,
  }) => {
    await addPhoto(client)
    await WaterChange.create({ tankId, userId, at: '2026-11-01', percent: 20 })
    const destroy = () => client.delete(`/api/v1/tanks/${tankId}`).header('cookie', cookie)

    s3.intercept = (method) => (method === 'DELETE' ? 500 : undefined)
    const failed = await destroy()
    failed.assertStatus(500)
    assert.equal(await WaterChange.countDocuments({ tankId }), 1)
    assert.isNotNull(await Tank.findById(tankId))

    s3.intercept = undefined
    const deleteMany = WaterChange.deleteMany
    WaterChange.deleteMany = (() => {
      throw new Error('database unavailable')
    }) as unknown as typeof WaterChange.deleteMany
    try {
      const partial = await destroy()
      partial.assertStatus(500)
    } finally {
      WaterChange.deleteMany = deleteMany
    }
    assert.equal(s3.objects.size, 0)
    assert.isNotNull(await Tank.findById(tankId))

    const finished = await destroy()
    finished.assertStatus(204)
    assert.isNull(await Tank.findById(tankId))
    assert.equal(await WaterChange.countDocuments({ tankId }), 0)
  })

  test('a Photo confirmed while its Tank is being deleted is deleted too', async ({
    client,
    assert,
  }) => {
    await addPhoto(client)
    const late = missingKey(tankId)
    s3.intercept = async (method) => {
      if (method !== 'DELETE') return
      s3.intercept = undefined
      s3.objects.set(late, jpeg)
      await Tank.updateOne({ _id: tankId }, { photoKey: late })
    }
    const deleted = await client.delete(`/api/v1/tanks/${tankId}`).header('cookie', cookie)
    deleted.assertStatus(204)
    assert.equal(s3.objects.size, 0)
    assert.isNull(await Tank.findById(tankId))
  })

  test('logs a 403 from S3 and objects left behind', async ({ client, assert }) => {
    const logged: unknown[][] = []
    const { warn, error } = Logger.prototype
    for (const level of ['warn', 'error'] as const) {
      Logger.prototype[level] = (fields: unknown, message?: unknown) => {
        logged.push([level, (fields as { key?: string }).key, message])
      }
    }
    try {
      const missing = missingKey(tankId)
      await confirm(client, missing)

      const first = await addPhoto(client)
      const replacement = await upload(client)
      s3.intercept = (method) => (method === 'DELETE' ? 500 : undefined)
      await confirm(client, replacement)

      photos.bucket = undefined
      await client.delete(`/api/v1/tanks/${tankId}`).header('cookie', cookie)

      assert.deepEqual(logged, [
        ['warn', missing, 'S3 answered 403 for an uploaded Photo'],
        ['error', first, 'Unused Photo object was not deleted'],
        ['warn', replacement, 'No photo bucket: Photo object left behind'],
      ])
    } finally {
      Object.assign(Logger.prototype, { warn, error })
    }
  })

  test('with no bucket, photo routes are a 503 and Tanks still read and delete', async ({
    client,
    assert,
  }) => {
    const key = await addPhoto(client)
    s3.requests = []
    photos.bucket = undefined
    for (const response of [
      await requestUpload(client, { contentType: 'image/jpeg', size: 5 }),
      await confirm(client, key),
      await remove(client),
    ]) {
      response.assertStatus(503)
      response.assertBody({ message: 'Photo storage is not configured' })
    }
    assert.isNull(await readPhotoUrl(client))
    assert.equal(await storedKey(), key)

    const deleted = await client.delete(`/api/v1/tanks/${tankId}`).header('cookie', cookie)
    deleted.assertStatus(204)
    assert.isNull(await Tank.findById(tankId))
    assert.deepEqual(s3.requests, [])
  })

  test("another User's Tank is a 404 and no token is a 401", async ({ client, assert }) => {
    const theirs = await Tank.create({
      name: 'Theirs',
      volumeLitres: 10,
      userId: new Types.ObjectId(),
    })
    const key = missingKey(theirs.id)
    await Tank.updateOne({ _id: theirs._id }, { photoKey: key })
    s3.objects.set(key, jpeg)
    const theirUrl = `/api/v1/tanks/${theirs.id}/photo`
    const body = { contentType: 'image/jpeg', size: 5 }

    for (const response of [
      await client.post(theirUrl).header('cookie', cookie).json(body),
      await client.put(theirUrl).header('cookie', cookie).json({ key }),
      await client.delete(theirUrl).header('cookie', cookie),
    ]) {
      response.assertStatus(404)
    }
    for (const response of [
      await client.post(theirUrl).json(body),
      await client.put(theirUrl).json({ key }),
      await client.delete(theirUrl),
    ]) {
      response.assertStatus(401)
      response.assertBody(unauthorized)
    }
    assert.deepEqual(s3.requests, [])
    assert.equal(await storedKey(theirs.id), key)
  })

  test('the stand-in answers preflight only for what production allows', async ({ assert }) => {
    const preflight = async (origin: string, method: string, headers: string) => {
      const response = await fetch(`${s3StandInUrl}/${s3StandInEnv.PHOTOS_BUCKET}/tanks/x`, {
        method: 'OPTIONS',
        headers: {
          origin,
          'access-control-request-method': method,
          'access-control-request-headers': headers,
        },
      })
      return response.headers.get('access-control-allow-origin')
    }
    const app = 'http://localhost:4173'
    assert.equal(await preflight(app, 'PUT', 'content-type'), app)
    assert.isNull(await preflight('http://evil.example', 'PUT', 'content-type'))
    assert.isNull(await preflight(app, 'DELETE', 'content-type'))
    assert.isNull(await preflight(app, 'PUT', 'content-type,x-amz-acl'))
  })
})
