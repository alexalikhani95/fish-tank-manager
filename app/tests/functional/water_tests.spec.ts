import { test } from '@japa/runner'
import { Types } from 'mongoose'
import { Tank } from '#models/tank'
import { User } from '#models/user'
import { WaterChange } from '#models/water_change'
import { WaterTest } from '#models/water_test'
import { clock } from '#services/clock'
import { createLoggedInUser, jwtOf, tokenCookie, unauthorized } from '../helpers/auth.js'

test.group('WaterTests', (group) => {
  let userId: Types.ObjectId
  let cookie: string
  let jwt: string
  let tankId: string
  const realNow = clock.now

  group.each.setup(async (t) => {
    await User.deleteMany({})
    await Tank.deleteMany({})
    await WaterChange.deleteMany({})
    await WaterTest.deleteMany({})
    const keeper = await createLoggedInUser(t.context.client, 'keeper@example.com')
    userId = keeper.user._id
    cookie = tokenCookie(keeper.login)
    jwt = jwtOf(keeper.login)
    const tank = await Tank.create({ name: 'Nano', volumeLitres: 30, userId })
    tankId = tank.id
    clock.now = () => new Date('2026-11-08T12:00:00Z')
    return () => {
      clock.now = realNow
    }
  })

  group.teardown(async () => {
    await WaterTest.deleteMany({})
  })

  const url = (id = tankId) => `/api/v1/tanks/${id}/water-tests`

  test('creates and reads a WaterTest, preserving zero and absent Readings', async ({
    client,
    assert,
  }) => {
    const created = await client
      .post(url())
      .header('cookie', cookie)
      .json({
        at: '2026-11-01',
        readings: { ammonia: 0, ph: 7.2, salinity: 1.025 },
        note: '  after dosing  ',
        tankId: new Types.ObjectId().toString(),
        userId: new Types.ObjectId().toString(),
        unknown: 42,
      })
    created.assertStatus(201)
    created.assertBodyContains({
      tankId,
      userId: userId.toString(),
      at: '2026-11-01',
      readings: { ammonia: 0, ph: 7.2, salinity: 1.025 },
      note: '  after dosing  ',
    })
    assert.notProperty(created.body(), 'unknown')
    assert.notProperty(created.body().readings, 'nitrate')
    assert.properties(created.body(), ['_id', 'createdAt', 'updatedAt'])
    const log = await client.get(url()).header('cookie', cookie)
    log.assertStatus(200)
    log.assertBody([created.body()])
  })

  test('Tank summaries derive the latest WaterTest without changing order or WaterChanges', async ({
    client,
    assert,
  }) => {
    const other = await Tank.create({ name: 'Newer', volumeLitres: 60, userId })
    for (const at of ['2026-11-03', '2026-10-01', '2026-11-01']) {
      const saved = await client
        .post(url())
        .header('cookie', cookie)
        .json({ at, readings: { nitrate: 20 } })
      saved.assertStatus(201)
    }
    await WaterChange.create({ tankId, userId, at: '2026-10-15', percent: 25 })
    const list = await client.get('/api/v1/tanks').header('cookie', cookie)
    list.assertStatus(200)
    assert.deepEqual(
      list
        .body()
        .map(
          (tank: {
            name: string
            lastWaterTestAt: string | null
            lastWaterChangeAt: string | null
          }) => [tank.name, tank.lastWaterTestAt, tank.lastWaterChangeAt]
        ),
      [
        ['Newer', null, null],
        ['Nano', '2026-11-03', '2026-10-15'],
      ]
    )
    const detail = await client.get(`/api/v1/tanks/${tankId}`).header('cookie', cookie)
    detail.assertBodyContains({ lastWaterTestAt: '2026-11-03', lastWaterChangeAt: '2026-10-15' })
    const empty = await client.get(`/api/v1/tanks/${other.id}`).header('cookie', cookie)
    empty.assertBodyContains({ lastWaterTestAt: null, lastWaterChangeAt: null })
  })

  test('Tank deletion removes its WaterTests while unrelated logs survive', async ({
    client,
    assert,
  }) => {
    const staying = await Tank.create({ name: 'Staying', volumeLitres: 10, userId })
    for (const id of [tankId, staying.id]) {
      const saved = await client
        .post(url(id))
        .header('cookie', cookie)
        .json({ at: '2026-11-01', readings: { nitrate: 20 } })
      saved.assertStatus(201)
    }
    const deleted = await client.delete(`/api/v1/tanks/${tankId}`).header('cookie', cookie)
    deleted.assertStatus(204)
    const missing = await client.get(`/api/v1/tanks/${tankId}`).header('cookie', cookie)
    missing.assertStatus(404)
    // Reuse the deleted Tank id as a fixture: any orphaned WaterTest would be visible again.
    await Tank.create({ _id: tankId, name: 'Replacement', volumeLitres: 10, userId })
    const empty = await client.get(url()).header('cookie', cookie)
    empty.assertStatus(200)
    empty.assertBody([])
    const kept = await client.get(url(staying.id)).header('cookie', cookie)
    kept.assertStatus(200)
    assert.lengthOf(kept.body(), 1)
  })

  test('empty logs and separate Tank logs, newest date then creation order', async ({
    client,
    assert,
  }) => {
    const empty = await client.get(url()).header('cookie', cookie)
    empty.assertStatus(200)
    empty.assertBody([])
    const other = await Tank.create({ name: 'Other', volumeLitres: 10, userId })
    for (const [at, nitrate] of [
      ['2026-10-01', 1],
      ['2026-11-01', 2],
      ['2026-11-01', 3],
      ['2026-10-15', 4],
    ] as const) {
      const saved = await client
        .post(url())
        .header('cookie', cookie)
        .json({ at, readings: { nitrate } })
      saved.assertStatus(201)
    }
    await WaterTest.create({
      tankId: other._id,
      userId,
      at: '2026-11-02',
      readings: { nitrate: 99 },
    })
    await WaterTest.create({
      tankId,
      userId: new Types.ObjectId(),
      at: '2026-11-02',
      readings: { nitrate: 88 },
    })
    const log = await client.get(url()).header('cookie', cookie)
    log.assertStatus(200)
    assert.deepEqual(
      log
        .body()
        .map((entry: { at: string; readings: { nitrate: number } }) => [
          entry.at,
          entry.readings.nitrate,
        ]),
      [
        ['2026-11-01', 3],
        ['2026-11-01', 2],
        ['2026-10-15', 4],
        ['2026-10-01', 1],
      ]
    )
    const detail = await client.get(`/api/v1/tanks/${tankId}`).header('cookie', cookie)
    detail.assertBodyContains({ lastWaterTestAt: '2026-11-01' })
    const list = await client.get('/api/v1/tanks').header('cookie', cookie)
    assert.equal(
      list.body().find((tank: { _id: string }) => tank._id === tankId).lastWaterTestAt,
      '2026-11-01'
    )
  })

  test('requires a nonempty object of known, finite, nonnegative numeric Readings', async ({
    client,
    assert,
  }) => {
    for (const [readings, field] of [
      [{}, 'readings'],
      [null, 'readings'],
      [[], 'readings'],
      ['20', 'readings'],
      [undefined, 'readings'],
      [{ typo: 20 }, 'readings.typo'],
      [{ nitrate: -1 }, 'readings.nitrate'],
      [{ nitrate: '20' }, 'readings.nitrate'],
      [{ nitrate: null }, 'readings.nitrate'],
      [{ nitrate: true }, 'readings.nitrate'],
    ] as const) {
      const invalid = await client
        .post(url())
        .header('cookie', cookie)
        .json({ at: '2026-11-01', readings })
      invalid.assertStatus(400)
      assert.include(
        invalid.body().errors.map((error: { field: string }) => error.field),
        field
      )
    }
    const unknown = await client
      .post(url())
      .header('cookie', cookie)
      .json({ at: '2026-11-01', readings: { nitrate: 1, copper: 2 } })
    unknown.assertBody({ errors: [{ field: 'readings.copper', message: 'Unknown field' }] })
    const log = await client.get(url()).header('cookie', cookie)
    log.assertBody([])
  })

  test('all eight Parameters accept zero or fractional Readings without rounding', async ({
    client,
  }) => {
    const readings = {
      ammonia: 0.25,
      nitrite: 0,
      nitrate: 20,
      ph: 7.2,
      gh: 4,
      kh: 3,
      temperature: 25.15,
      salinity: 1.025,
    }
    const saved = await client
      .post(url())
      .header('cookie', cookie)
      .json({ at: '2026-11-01', readings })
    saved.assertStatus(201)
    saved.assertBodyContains({ readings })
    const log = await client.get(url()).header('cookie', cookie)
    log.assertBodyContains([{ readings }])
  })

  test('preserves omitted, empty, whitespace and untrimmed notes; rejects invalid types', async ({
    client,
    assert,
  }) => {
    for (const note of [undefined, '', '   ', '  after dosing  ']) {
      const saved = await client
        .post(url())
        .header('cookie', cookie)
        .json({ at: '2026-11-01', readings: { nitrate: 20 }, note })
      saved.assertStatus(201)
      assert.strictEqual(saved.body().note, note)
      const log = await client.get(url()).header('cookie', cookie)
      assert.strictEqual(log.body()[0].note, note)
    }
    for (const note of [null, 5, ['a'], { text: 'a' }]) {
      const invalid = await client
        .post(url())
        .header('cookie', cookie)
        .json({ at: '2026-11-01', readings: { nitrate: 20 }, note })
      invalid.assertStatus(400)
      assert.deepEqual(
        invalid.body().errors.map((error: { field: string }) => error.field),
        ['note']
      )
    }
  })

  test('rejects malformed or impossible calendar dates and allows old leap days', async ({
    client,
    assert,
  }) => {
    for (const at of [
      '2023-02-29',
      '2026-02-30',
      '2026-13-01',
      '2026-00-10',
      '2026-11-1',
      '26-11-01',
      '2026/11/01',
      '2026-11-01T00:00:00Z',
      '2026-11-01 ',
      '',
      20261101,
      null,
      undefined,
    ]) {
      const invalid = await client
        .post(url())
        .header('cookie', cookie)
        .json({ at, readings: { nitrate: 20 } })
      invalid.assertStatus(400)
      assert.deepEqual(
        invalid.body().errors.map((error: { field: string }) => error.field),
        ['at']
      )
    }
    for (const at of ['2024-02-29', '2000-02-29', '1999-01-01']) {
      const saved = await client
        .post(url())
        .header('cookie', cookie)
        .json({ at, readings: { nitrate: 20 } })
      saved.assertStatus(201)
    }
  })

  test('allows at most UTC today plus one across day, month and year boundaries', async ({
    client,
  }) => {
    for (const [now, allowed, future] of [
      ['2026-11-08T00:00:00Z', '2026-11-09', '2026-11-10'],
      ['2026-11-08T23:59:59.999Z', '2026-11-09', '2026-11-10'],
      ['2024-02-28T23:30:00Z', '2024-02-29', '2024-03-01'],
      ['2024-02-29T10:00:00Z', '2024-03-01', '2024-03-02'],
      ['2026-12-31T22:00:00Z', '2027-01-01', '2027-01-02'],
    ]) {
      clock.now = () => new Date(now)
      const saved = await client
        .post(url())
        .header('cookie', cookie)
        .json({ at: allowed, readings: { nitrate: 20 } })
      saved.assertStatus(201)
      const invalid = await client
        .post(url())
        .header('cookie', cookie)
        .json({ at: future, readings: { nitrate: 20 } })
      invalid.assertStatus(400)
      invalid.assertBody({ errors: [{ field: 'at', message: 'Date cannot be in the future' }] })
    }
  })

  test('auth runs before Tank lookup on both routes', async ({ client }) => {
    for (const id of [tankId, 'abc', new Types.ObjectId().toString()]) {
      for (const response of [await client.get(url(id)), await client.post(url(id)).json({})]) {
        response.assertStatus(401)
        response.assertBody(unauthorized)
      }
    }
  })

  test('foreign, malformed and missing Tanks are 404 on both routes', async ({
    client,
    assert,
  }) => {
    const other = await createLoggedInUser(client, 'other@example.com')
    const theirs = await Tank.create({ name: 'Theirs', volumeLitres: 10, userId: other.user._id })
    const saved = await client
      .post(url(theirs.id))
      .header('cookie', tokenCookie(other.login))
      .json({ at: '2026-11-01', readings: { nitrate: 55 } })
    saved.assertStatus(201)
    for (const id of [
      theirs.id,
      new Types.ObjectId().toString(),
      'abc',
      '0123456789abcdef0123456z',
    ]) {
      const read = await client.get(url(id)).header('cookie', cookie)
      read.assertStatus(404)
      const write = await client
        .post(url(id))
        .header('cookie', cookie)
        .json({ at: '2026-11-01', readings: { nitrate: 20 } })
      write.assertStatus(404)
    }
    const deleted = await client.delete(`/api/v1/tanks/${theirs.id}`).header('cookie', cookie)
    deleted.assertStatus(404)
    const kept = await client.get(url(theirs.id)).header('cookie', tokenCookie(other.login))
    kept.assertStatus(200)
    assert.lengthOf(kept.body(), 1)
    kept.assertBodyContains([{ readings: { nitrate: 55 } }])
  })

  test('bearer fallback works for create and list without a cookie', async ({ client }) => {
    const saved = await client
      .post(url())
      .bearerToken(jwt)
      .json({ at: '2026-11-01', readings: { nitrate: 20 } })
    saved.assertStatus(201)
    const log = await client.get(url()).bearerToken(jwt)
    log.assertStatus(200)
    log.assertBody([saved.body()])
  })

  test('rejects a JSON number that overflows to infinity', async ({ client }) => {
    // JSON.stringify(Infinity) gives null; send the actual numeric JSON token instead.
    const invalid = await client
      .post(url())
      .header('cookie', cookie)
      .unsafeJson('{"at":"2026-11-01","readings":{"nitrate":1e400}}')
    invalid.assertStatus(400)
    invalid.assertBodyContains({ errors: [{ field: 'readings.nitrate' }] })
    const log = await client.get(url()).header('cookie', cookie)
    log.assertBody([])
  })
})
