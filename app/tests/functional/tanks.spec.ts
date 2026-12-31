import { test } from '@japa/runner'
import { Types } from 'mongoose'
import { Tank } from '#models/tank'
import { User } from '#models/user'
import { WaterChange } from '#models/water_change'
import { WaterTest } from '#models/water_test'
import { createLoggedInUser, jwtOf, tokenCookie, unauthorized } from '../helpers/auth.js'

test.group('Tanks', (group) => {
  let userId: Types.ObjectId
  let cookie: string
  let jwt: string

  group.each.setup(async () => {
    await User.deleteMany({})
    await Tank.deleteMany({})
    await WaterChange.deleteMany({})
    await WaterTest.deleteMany({})
  })

  group.teardown(async () => {
    await WaterChange.deleteMany({})
    await WaterTest.deleteMany({})
  })

  group.each.setup(async (t) => {
    const keeper = await createLoggedInUser(t.context.client, 'keeper@example.com')
    userId = keeper.user._id
    cookie = tokenCookie(keeper.login)
    jwt = jwtOf(keeper.login)
  })

  test('creates a tank for the current user', async ({ client, assert }) => {
    const response = await client
      .post('/api/v1/tanks')
      .header('cookie', cookie)
      .json({ name: 'Nano', volumeLitres: 30 })

    response.assertStatus(201)
    response.assertBodyContains({ name: 'Nano', volumeLitres: 30 })
    assert.equal(response.body().userId, userId.toString())
  })

  test('rejects a tank with no name, naming the field', async ({ client, assert }) => {
    const response = await client
      .post('/api/v1/tanks')
      .header('cookie', cookie)
      .json({ volumeLitres: 30 })

    response.assertStatus(400)
    assert.deepEqual(
      response.body().errors.map((error: { field: string }) => error.field),
      ['name']
    )
  })

  test('rejects a volume of zero', async ({ client }) => {
    const response = await client
      .post('/api/v1/tanks')
      .header('cookie', cookie)
      .json({ name: 'Nano', volumeLitres: 0 })

    response.assertStatus(400)
  })

  test('accepts any volume above zero', async ({ client }) => {
    const response = await client
      .post('/api/v1/tanks')
      .header('cookie', cookie)
      .json({ name: 'Jar', volumeLitres: 0.05 })

    response.assertStatus(201)
  })

  test('lists only the current user tanks, newest first', async ({ client, assert }) => {
    await Tank.create({ name: 'Older', volumeLitres: 60, userId })
    await Tank.create({ name: 'Newer', volumeLitres: 120, userId })
    await Tank.create({
      name: 'Someone else',
      volumeLitres: 200,
      userId: new Types.ObjectId(),
    })

    const response = await client.get('/api/v1/tanks').header('cookie', cookie)

    response.assertStatus(200)
    assert.deepEqual(
      response.body().map((tank: { name: string }) => tank.name),
      ['Newer', 'Older']
    )
  })

  test('list and detail derive lastWaterChangeAt, never storing it', async ({ client, assert }) => {
    const older = await Tank.create({ name: 'Older', volumeLitres: 60, userId })
    const newer = await Tank.create({ name: 'Newer', volumeLitres: 120, userId })
    for (const at of ['2026-10-01', '2026-11-03', '2026-10-20']) {
      await WaterChange.create({ tankId: older._id, userId, at, percent: 20 })
    }
    // Another User's entry on the same Tank id must not count.
    await WaterChange.create({
      tankId: newer._id,
      userId: new Types.ObjectId(),
      at: '2026-11-05',
      percent: 20,
    })

    const list = await client.get('/api/v1/tanks').header('cookie', cookie)
    list.assertStatus(200)
    assert.deepEqual(
      list
        .body()
        .map((tank: { name: string; lastWaterChangeAt: string | null }) => [
          tank.name,
          tank.lastWaterChangeAt,
        ]),
      [
        ['Newer', null],
        ['Older', '2026-11-03'],
      ]
    )
    // Existing fields are kept as they were.
    assert.containsSubset(list.body()[1], {
      _id: older.id,
      name: 'Older',
      volumeLitres: 60,
      userId: userId.toString(),
    })
    assert.properties(list.body()[1], ['createdAt', 'updatedAt'])

    const detail = await client.get(`/api/v1/tanks/${older.id}`).header('cookie', cookie)
    detail.assertStatus(200)
    detail.assertBodyContains({ _id: older.id, name: 'Older', lastWaterChangeAt: '2026-11-03' })
    const empty = await client.get(`/api/v1/tanks/${newer.id}`).header('cookie', cookie)
    empty.assertBodyContains({ lastWaterChangeAt: null })

    const stored = await Tank.collection.findOne({ _id: older._id })
    assert.notProperty(stored, 'lastWaterChangeAt')
  })

  test('reads one tank', async ({ client }) => {
    const tank = await Tank.create({ name: 'Shrimp bowl', volumeLitres: 20, userId })

    const response = await client.get(`/api/v1/tanks/${tank.id}`).header('cookie', cookie)

    response.assertStatus(200)
    response.assertBodyContains({ name: 'Shrimp bowl' })
  })

  test('updates a tank', async ({ client }) => {
    const tank = await Tank.create({ name: 'Old name', volumeLitres: 54, userId })

    const response = await client
      .patch(`/api/v1/tanks/${tank.id}`)
      .header('cookie', cookie)
      .json({ name: 'New name' })

    response.assertStatus(200)
    response.assertBodyContains({ name: 'New name', volumeLitres: 54 })
  })

  test('stores, trims, keeps and clears brand and model', async ({ client, assert }) => {
    const limit = 'x'.repeat(80)
    const created = await client
      .post('/api/v1/tanks')
      .header('cookie', cookie)
      .json({ name: 'Nano', volumeLitres: 30, brand: '  Fluval ', model: ` ${limit} ` })
    created.assertStatus(201)
    created.assertBodyContains({ brand: 'Fluval', model: limit })

    const url = `/api/v1/tanks/${created.body()._id}`
    const patch = (body: object) => client.patch(url).header('cookie', cookie).json(body)
    const renamed = await patch({ name: 'Renamed' })
    renamed.assertBodyContains({ name: 'Renamed', brand: 'Fluval', model: limit })
    const changed = await patch({ brand: '', model: ' Flex ' })
    changed.assertStatus(200)
    changed.assertBodyContains({ brand: '', model: 'Flex' })

    const detail = await client.get(url).header('cookie', cookie)
    detail.assertBodyContains({ brand: '', model: 'Flex' })
    const list = await client.get('/api/v1/tanks').header('cookie', cookie)
    assert.containsSubset(list.body(), [{ brand: '', model: 'Flex' }])
  })

  test('a tank without brand or model reads and updates as empty strings', async ({
    client,
    assert,
  }) => {
    const created = await client
      .post('/api/v1/tanks')
      .header('cookie', cookie)
      .json({ name: 'New', volumeLitres: 30 })
    created.assertBodyContains({ brand: '', model: '' })

    // Written before the fields existed, so past the model's defaults.
    const { insertedId } = await Tank.collection.insertOne({
      name: 'Old',
      volumeLitres: 60,
      userId,
    })
    const url = `/api/v1/tanks/${insertedId}`
    const detail = await client.get(url).header('cookie', cookie)
    detail.assertStatus(200)
    detail.assertBodyContains({ name: 'Old', brand: '', model: '' })
    const list = await client.get('/api/v1/tanks').header('cookie', cookie)
    assert.lengthOf(
      list
        .body()
        .filter((tank: { brand: string; model: string }) => tank.brand === '' && tank.model === ''),
      2
    )
    const updated = await client.patch(url).header('cookie', cookie).json({ name: 'Older' })
    updated.assertBodyContains({ name: 'Older', brand: '', model: '' })
  })

  test('rejects a brand or model that is too long or not text', async ({ client, assert }) => {
    const tank = await Tank.create({ name: 'Nano', volumeLitres: 30, userId })
    for (const field of ['brand', 'model']) {
      for (const value of ['x'.repeat(81), null, 5]) {
        for (const response of [
          await client
            .post('/api/v1/tanks')
            .header('cookie', cookie)
            .json({ name: 'Nano', volumeLitres: 30, [field]: value }),
          await client
            .patch(`/api/v1/tanks/${tank.id}`)
            .header('cookie', cookie)
            .json({ [field]: value }),
        ]) {
          response.assertStatus(400)
          assert.deepEqual(
            response.body().errors.map((error: { field: string }) => error.field),
            [field]
          )
        }
      }
    }
    assert.equal(await Tank.countDocuments({ userId }), 1)
  })

  test('stores, replaces, keeps and clears fish and plants', async ({ client, assert }) => {
    const limit = 'x'.repeat(80)
    const created = await client
      .post('/api/v1/tanks')
      .header('cookie', cookie)
      .json({
        name: 'Nano',
        volumeLitres: 30,
        fish: [
          { name: ' Neon tetra ', count: 6 },
          { name: limit, count: 9999 },
        ],
        plants: [{ name: ' Anubias ' }, { name: limit }],
      })
    created.assertStatus(201)
    const fish = [
      { name: 'Neon tetra', count: 6 },
      { name: limit, count: 9999 },
    ]
    const plants = [{ name: 'Anubias' }, { name: limit }]
    // Exact: rows carry no _id.
    assert.deepEqual(created.body().fish, fish)
    assert.deepEqual(created.body().plants, plants)

    const url = `/api/v1/tanks/${created.body()._id}`
    const patch = async (body: object) => {
      const response = await client.patch(url).header('cookie', cookie).json(body)
      response.assertStatus(200)
      return response.body()
    }
    const renamed = await patch({ name: 'Renamed' })
    assert.deepEqual([renamed.fish, renamed.plants], [fish, plants])
    const replaced = await patch({ fish: [{ name: 'Guppy', count: 1 }] })
    assert.deepEqual([replaced.fish, replaced.plants], [[{ name: 'Guppy', count: 1 }], plants])
    const cleared = await patch({ plants: [] })
    assert.deepEqual([cleared.fish, cleared.plants], [[{ name: 'Guppy', count: 1 }], []])

    const detail = await client.get(url).header('cookie', cookie)
    const list = await client.get('/api/v1/tanks').header('cookie', cookie)
    for (const tank of [detail.body(), list.body()[0]])
      assert.deepEqual([tank.fish, tank.plants], [[{ name: 'Guppy', count: 1 }], []])

    const full = Array.from({ length: 100 }, (_, i) => ({ name: `Kind ${i}` }))
    const filled = await patch({ fish: full.map((row) => ({ ...row, count: 2 })), plants: full })
    assert.lengthOf(filled.fish, 100)
    assert.lengthOf(filled.plants, 100)
  })

  test('a tank without fish or plants reads and updates as empty arrays', async ({
    client,
    assert,
  }) => {
    const created = await client
      .post('/api/v1/tanks')
      .header('cookie', cookie)
      .json({ name: 'New', volumeLitres: 30 })
    assert.deepEqual([created.body().fish, created.body().plants], [[], []])

    // Written before the fields existed, so past the model's defaults.
    const { insertedId } = await Tank.collection.insertOne({
      name: 'Old',
      volumeLitres: 60,
      userId,
    } as never)
    const url = `/api/v1/tanks/${insertedId}`
    const detail = await client.get(url).header('cookie', cookie)
    const list = await client.get('/api/v1/tanks').header('cookie', cookie)
    const renamed = await client.patch(url).header('cookie', cookie).json({ name: 'Older' })
    assert.lengthOf(list.body(), 2)
    for (const tank of [detail.body(), ...list.body(), renamed.body()])
      assert.deepEqual([tank.fish, tank.plants], [[], []])
    const stocked = await client
      .patch(url)
      .header('cookie', cookie)
      .json({ plants: [{ name: 'Moss' }] })
    assert.deepEqual([stocked.body().fish, stocked.body().plants], [[], [{ name: 'Moss' }]])
  })

  test('rejects bad fish and plants, naming the row, and stores nothing', async ({
    client,
    assert,
  }) => {
    const fish = [{ name: 'Guppy', count: 3 }]
    const tank = await Tank.create({ name: 'Nano', volumeLitres: 30, userId, fish })
    const ok = { name: 'Guppy', count: 1 }
    const cases: [object, string][] = [
      ...['', '  ', 'x'.repeat(81), 5, null, undefined].flatMap((name): [object, string][] => [
        [{ fish: [ok, { name, count: 1 }] }, 'fish.1.name'],
        [{ plants: [{ name: 'Moss' }, { name }] }, 'plants.1.name'],
      ]),
      ...[0, -1, 1.5, 10000, '6', null, undefined].map((count): [object, string] => [
        { fish: [ok, { name: 'Guppy', count }] },
        'fish.1.count',
      ]),
      [{ fish: [{ ...ok, species: 'x' }] }, 'fish.0.species'],
      [{ plants: [{ name: 'Moss', count: 1 }] }, 'plants.0.count'],
      [{ fish: Array(101).fill(ok) }, 'fish'],
      [{ plants: Array(101).fill({ name: 'Moss' }) }, 'plants'],
      [{ fish: null }, 'fish'],
      [{ plants: 'Moss' }, 'plants'],
    ]
    for (const [body, field] of cases) {
      for (const response of [
        await client
          .post('/api/v1/tanks')
          .header('cookie', cookie)
          .json({ name: 'Nano', volumeLitres: 30, ...body }),
        await client.patch(`/api/v1/tanks/${tank.id}`).header('cookie', cookie).json(body),
      ]) {
        response.assertStatus(400)
        assert.deepEqual(
          response.body().errors.map((error: { field: string }) => error.field),
          [field]
        )
      }
    }
    assert.equal(await Tank.countDocuments({ userId }), 1)
    const kept = await client.get(`/api/v1/tanks/${tank.id}`).header('cookie', cookie)
    assert.deepEqual([kept.body().fish, kept.body().plants], [fish, []])
  })

  test('rejects an update that sets the volume to zero', async ({ client }) => {
    const tank = await Tank.create({ name: 'Nano', volumeLitres: 30, userId })

    const response = await client
      .patch(`/api/v1/tanks/${tank.id}`)
      .header('cookie', cookie)
      .json({ volumeLitres: 0 })

    response.assertStatus(400)
  })

  test('rejects an update with a misspelled or empty body', async ({ client, assert }) => {
    const tank = await Tank.create({ name: 'Nano', volumeLitres: 30, userId })

    for (const body of [{ volume: 60 }, {}]) {
      const response = await client
        .patch(`/api/v1/tanks/${tank.id}`)
        .header('cookie', cookie)
        .json(body)
      response.assertStatus(400)
    }

    const misspelled = await client
      .patch(`/api/v1/tanks/${tank.id}`)
      .header('cookie', cookie)
      .json({ volume: 60 })
    assert.deepInclude(misspelled.body().errors, { field: 'volume', message: 'Unknown field' })
  })

  test('deletes a tank', async ({ client, assert }) => {
    const tank = await Tank.create({ name: 'Going', volumeLitres: 10, userId })

    const response = await client.delete(`/api/v1/tanks/${tank.id}`).header('cookie', cookie)

    response.assertStatus(204)
    assert.isNull(await Tank.findById(tank.id))
  })

  test('deleting a tank deletes its WaterChanges and nothing else', async ({ client, assert }) => {
    const going = await Tank.create({ name: 'Going', volumeLitres: 10, userId })
    const staying = await Tank.create({ name: 'Staying', volumeLitres: 10, userId })
    await WaterChange.create({ tankId: going._id, userId, at: '2026-11-01', percent: 20 })
    await WaterChange.create({ tankId: going._id, userId, at: '2026-11-02', percent: 30 })
    await WaterChange.create({ tankId: staying._id, userId, at: '2026-11-01', percent: 40 })
    const foreignUser = new Types.ObjectId()
    await WaterChange.create({
      tankId: going._id,
      userId: foreignUser,
      at: '2026-11-01',
      percent: 50,
    })

    const response = await client.delete(`/api/v1/tanks/${going.id}`).header('cookie', cookie)

    response.assertStatus(204)
    assert.isNull(await Tank.findById(going.id))
    assert.equal(await WaterChange.countDocuments({ tankId: going._id, userId }), 0)
    assert.equal(await WaterChange.countDocuments({ tankId: staying._id }), 1)
    // Scoped by owner too: another User's row is not this delete's to remove.
    assert.equal(await WaterChange.countDocuments({ userId: foreignUser }), 1)
    assert.isNotNull(await Tank.findById(staying.id))
  })

  test('a failed WaterChange delete is an error and keeps the tank', async ({ client, assert }) => {
    const tank = await Tank.create({ name: 'Kept', volumeLitres: 10, userId })
    const original = WaterChange.deleteMany
    WaterChange.deleteMany = (() => {
      throw new Error('database unavailable')
    }) as unknown as typeof WaterChange.deleteMany
    try {
      const response = await client.delete(`/api/v1/tanks/${tank.id}`).header('cookie', cookie)
      response.assertStatus(500)
    } finally {
      WaterChange.deleteMany = original
    }
    assert.isNotNull(await Tank.findById(tank.id))
  })

  test('a delete that fails part-way keeps the tank, and a second delete finishes', async ({
    client,
    assert,
  }) => {
    const tank = await Tank.create({ name: 'Half gone', volumeLitres: 10, userId })
    await WaterChange.create({ tankId: tank._id, userId, at: '2026-11-01', percent: 20 })
    await WaterTest.create({ tankId: tank._id, userId, at: '2026-11-01', readings: { ph: 7 } })
    const url = `/api/v1/tanks/${tank.id}`
    const original = WaterTest.deleteMany
    WaterTest.deleteMany = (() => {
      throw new Error('database unavailable')
    }) as unknown as typeof WaterTest.deleteMany
    try {
      const failed = await client.delete(url).header('cookie', cookie)
      failed.assertStatus(500)
    } finally {
      WaterTest.deleteMany = original
    }
    const kept = await client.get(url).header('cookie', cookie)
    kept.assertStatus(200)
    kept.assertBodyContains({ lastWaterChangeAt: null, lastWaterTestAt: '2026-11-01' })

    const finished = await client.delete(url).header('cookie', cookie)
    finished.assertStatus(204)
    assert.equal(await WaterTest.countDocuments({ tankId: tank._id }), 0)
    const gone = await client.get(url).header('cookie', cookie)
    gone.assertStatus(404)
  })

  test("deleting another user's tank keeps its WaterChanges", async ({ client, assert }) => {
    const theirs = await Tank.create({
      name: 'Theirs',
      volumeLitres: 10,
      userId: new Types.ObjectId(),
    })
    await WaterChange.create({
      tankId: theirs._id,
      userId: theirs.userId,
      at: '2026-11-01',
      percent: 20,
    })

    const response = await client.delete(`/api/v1/tanks/${theirs.id}`).header('cookie', cookie)

    response.assertStatus(404)
    assert.equal(await WaterChange.countDocuments({ tankId: theirs._id }), 1)
  })

  /**
   * The one that matters: a Tank belonging to someone else must look like it
   * does not exist, on every route (docs/design/hld.md → Ownership).
   */
  test("another user's tank is a 404, not a 403", async ({ client, assert }) => {
    const other = await createLoggedInUser(client, 'other@example.com')
    const theirs = await Tank.create({
      name: 'Not yours',
      volumeLitres: 100,
      userId: other.user._id,
    })

    // Positive control: the real owner reaches it, so the keeper's 404 is about ownership.
    const owner = await client
      .get(`/api/v1/tanks/${theirs.id}`)
      .header('cookie', tokenCookie(other.login))
    owner.assertStatus(200)

    for (const response of [
      await client.get(`/api/v1/tanks/${theirs.id}`).header('cookie', cookie),
      await client
        .patch(`/api/v1/tanks/${theirs.id}`)
        .header('cookie', cookie)
        .json({ name: 'Mine now' }),
      await client.delete(`/api/v1/tanks/${theirs.id}`).header('cookie', cookie),
    ]) {
      response.assertStatus(404)
    }

    // Untouched: a 404 that still wrote or deleted would be a leak.
    const after = await Tank.findById(theirs.id)
    assert.equal(after?.name, 'Not yours')
  })

  test('every tank route without a token is the exact 401', async ({ client }) => {
    // Auth comes first: even a malformed id is a 401 without a token.
    for (const id of ['0123456789abcdef01234567', 'abc']) {
      for (const response of [
        await client.get('/api/v1/tanks'),
        await client.post('/api/v1/tanks').json({ name: 'Nano', volumeLitres: 30 }),
        await client.get(`/api/v1/tanks/${id}`),
        await client.patch(`/api/v1/tanks/${id}`).json({ name: 'x' }),
        await client.delete(`/api/v1/tanks/${id}`),
      ]) {
        response.assertStatus(401)
        response.assertBody(unauthorized)
      }
    }
  })

  test('accepts an Authorization: Bearer header with no cookie', async ({ client, assert }) => {
    await Tank.create({ name: 'Mine', volumeLitres: 40, userId })
    await Tank.create({ name: 'Someone else', volumeLitres: 40, userId: new Types.ObjectId() })

    const response = await client.get('/api/v1/tanks').bearerToken(jwt)

    response.assertStatus(200)
    assert.deepEqual(
      response.body().map((tank: { name: string }) => tank.name),
      ['Mine']
    )
  })

  test('an id that is not an ObjectId is a 404, not a 500', async ({ client }) => {
    for (const response of [
      await client.get('/api/v1/tanks/abc').header('cookie', cookie),
      await client.patch('/api/v1/tanks/abc').header('cookie', cookie).json({ name: 'x' }),
      await client.delete('/api/v1/tanks/abc').header('cookie', cookie),
    ]) {
      response.assertStatus(404)
    }
  })
})

test.group('Health', () => {
  test('reports the database connection', async ({ client }) => {
    const response = await client.get('/api/v1/health')

    response.assertStatus(200)
    response.assertBody({ status: 'ok', database: 'connected' })
  })
})
