import { test } from '@japa/runner'
import type { ApiClient } from '@japa/api-client'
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

  /** Log a WaterTest through the API and return the created entry. */
  const log = async (client: ApiClient, body: object) => {
    const saved = await client.post(url()).header('cookie', cookie).json(body)
    saved.assertStatus(201)
    return saved.body()
  }

  test('corrects supplied fields and replaces Readings wholesale, keeping identity and creation order', async ({
    client,
    assert,
  }) => {
    const original = await log(client, {
      at: '2026-11-01',
      readings: { ammonia: 0.25, nitrate: 20, temperature: 25.144444444444446 },
      note: 'Original',
    })
    const second = await log(client, { at: '2026-11-01', readings: { ph: 7 } })
    const readings = { ammonia: 0, temperature: 25.144444444444446 }
    const updated = await client.patch(`${url()}/${original._id}`).header('cookie', cookie).json({
      readings,
      _id: second._id,
      tankId: new Types.ObjectId().toString(),
      userId: new Types.ObjectId().toString(),
      createdAt: '2000-01-01',
    })
    updated.assertStatus(200)
    const { updatedAt, ...kept } = updated.body()
    const { updatedAt: before, ...expected } = original
    assert.deepEqual(kept, { ...expected, readings })
    assert.notEqual(updatedAt, before)
    const cleared = await client
      .patch(`${url()}/${original._id}`)
      .bearerToken(jwt)
      .json({ note: '' })
    cleared.assertStatus(200)
    assert.deepEqual(cleared.body().readings, readings)
    assert.strictEqual(cleared.body().note, '')
    const entries = await client.get(url()).header('cookie', cookie)
    entries.assertBody([second, cleared.body()])
    const moved = await client
      .patch(`${url()}/${original._id}`)
      .header('cookie', cookie)
      .json({ at: '2026-10-01' })
    moved.assertStatus(200)
    assert.deepEqual(moved.body().readings, readings)
    assert.strictEqual(moved.body().at, '2026-10-01')
  })

  test('deletion and date corrections refresh the latest test date through the final entry', async ({
    client,
    assert,
  }) => {
    const first = await log(client, { at: '2026-10-01', readings: { nitrate: 1 } })
    const last = await log(client, { at: '2026-11-01', readings: { nitrate: 2 } })
    const summary = async (expected: string | null) => {
      const detail = await client.get(`/api/v1/tanks/${tankId}`).header('cookie', cookie)
      assert.equal(detail.body().lastWaterTestAt, expected)
      const dashboard = await client.get('/api/v1/tanks').header('cookie', cookie)
      assert.equal(dashboard.body()[0].lastWaterTestAt, expected)
    }
    const changed = await client
      .patch(`${url()}/${last._id}`)
      .header('cookie', cookie)
      .json({ at: '2026-09-01' })
    changed.assertStatus(200)
    await summary('2026-10-01')
    const removed = await client.delete(`${url()}/${first._id}`).header('cookie', cookie)
    removed.assertStatus(204)
    await summary('2026-09-01')
    const repeated = await client.delete(`${url()}/${first._id}`).header('cookie', cookie)
    repeated.assertStatus(404)
    const final = await client.delete(`${url()}/${last._id}`).bearerToken(jwt)
    final.assertStatus(204)
    await summary(null)
    const entries = await client.get(url()).header('cookie', cookie)
    entries.assertBody([])
  })

  test('mutation ownership and missing-entry checks run before payload validation', async ({
    client,
    assert,
  }) => {
    const own = await log(client, { at: '2026-11-01', readings: { nitrate: 20 } })
    const foreignUser = await createLoggedInUser(client, 'foreign@example.com')
    const otherTank = await Tank.create({ name: 'Other', volumeLitres: 60, userId })
    const foreignTank = await Tank.create({
      name: 'Foreign',
      volumeLitres: 60,
      userId: foreignUser.user._id,
    })
    const entry = { at: '2026-11-02', readings: { nitrate: 30 } }
    const other = await WaterTest.create({ ...entry, tankId: otherTank._id, userId })
    const foreign = await WaterTest.create({
      ...entry,
      tankId: foreignTank._id,
      userId: foreignUser.user._id,
    })
    const mismatched = await WaterTest.create({ ...entry, tankId, userId: foreignUser.user._id })
    for (const [tank, id] of [
      [tankId, 'abc'],
      [tankId, '0123456789abcdef0123456z'],
      [tankId, new Types.ObjectId().toString()],
      [tankId, other.id],
      [tankId, foreign.id],
      [tankId, mismatched.id],
      [foreignTank.id, foreign.id],
      ['abc', own._id],
      [new Types.ObjectId().toString(), own._id],
    ]) {
      const path = `${url(tank)}/${id}`
      // Neither a valid nor an invalid body reaches an entry that is not there.
      for (const body of [{ readings: {} }, { readings: { nitrate: 99 } }]) {
        const patch = await client.patch(path).header('cookie', cookie).json(body)
        patch.assertStatus(404)
      }
      const remove = await client.delete(path).header('cookie', cookie)
      remove.assertStatus(404)
      for (const response of [
        await client.patch(path).json({ readings: {} }),
        await client.delete(path),
      ]) {
        response.assertStatus(401)
        response.assertBody(unauthorized)
      }
    }
    const ownLog = await client.get(url()).header('cookie', cookie)
    ownLog.assertBody([own])
    const otherLog = await client.get(url(otherTank.id)).header('cookie', cookie)
    otherLog.assertBodyContains([{ _id: other.id, readings: { nitrate: 30 } }])
    const foreignLog = await client
      .get(url(foreignTank.id))
      .header('cookie', tokenCookie(foreignUser.login))
    foreignLog.assertBodyContains([{ _id: foreign.id, readings: { nitrate: 30 } }])
    assert.lengthOf(otherLog.body(), 1)
    assert.lengthOf(foreignLog.body(), 1)
  })

  test('partial updates use create validation and never write a rejected patch', async ({
    client,
    assert,
  }) => {
    const created = await log(client, {
      at: '2026-11-01',
      readings: { nitrate: 20 },
      note: 'Keep',
    })
    for (const [payload, field] of [
      [{}, ''],
      [{ userId: new Types.ObjectId().toString(), nonsense: true }, ''],
      ...[{}, null, [], '20'].map((readings) => [{ readings }, 'readings']),
      [{ readings: { nitrate: 1, copper: 2 } }, 'readings.copper'],
      ...[-1, '20', null, true].map((nitrate) => [{ readings: { nitrate } }, 'readings.nitrate']),
      ...['2026-02-30', '2999-01-01', '', null].map((at) => [{ at }, 'at']),
      ...[null, 5, [], {}].map((note) => [{ note }, 'note']),
      // One bad field rejects the whole patch.
      [{ at: '2026-10-01', readings: { nitrate: -1 } }, 'readings.nitrate'],
    ] as [object, string][]) {
      const response = await client
        .patch(`${url()}/${created._id}`)
        .header('cookie', cookie)
        .json(payload)
      response.assertStatus(400)
      assert.deepEqual(
        response.body().errors.map((error: { field: string }) => error.field),
        [field]
      )
    }
    // With no known Reading at all, the empty-set error may come along too.
    const unknown = await client
      .patch(`${url()}/${created._id}`)
      .header('cookie', cookie)
      .json({ readings: { copper: 2 } })
    unknown.assertStatus(400)
    unknown.assertBodyContains({ errors: [{ field: 'readings.copper' }] })
    const entries = await client.get(url()).header('cookie', cookie)
    entries.assertBody([created])
  })
})
