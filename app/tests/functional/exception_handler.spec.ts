import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import HttpExceptionHandler from '#exceptions/handler'

/** What production answers: the handler with debug off, as it is when NODE_ENV=production. */
async function answer(error: Error) {
  const handler = new HttpExceptionHandler()
  handler['debug'] = false
  const ctx = await testUtils.createHttpContext()
  ctx.request.request.headers.accept = 'application/json'
  await handler.handle(error, ctx)
  return { status: ctx.response.getStatus(), body: ctx.response.getBody() }
}

test.group('Exception handler in production', () => {
  test('an unexpected 500 says nothing about the error', async ({ assert }) => {
    const error = new Error('AccessDenied: arn:aws:s3:::bucket/tanks/1/key.jpg')
    assert.deepEqual(await answer(error), {
      status: 500,
      body: { message: 'Internal server error' },
    })
  })

  test('other statuses keep their message', async ({ assert }) => {
    for (const status of [404, 503]) {
      const error = Object.assign(new Error('Said on purpose'), { status })
      assert.deepEqual(await answer(error), { status, body: { message: 'Said on purpose' } })
    }
  })
})
