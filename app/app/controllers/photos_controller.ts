import type { HttpContext } from '@adonisjs/core/http'
import { Tank } from '#models/tank'
import { createUpload, deletePhoto, headPhoto, photos, photoUrlFor } from '#services/photo_service'
import { confirmPhotoSchema, createPhotoSchema } from '#validators/photo_validator'

const notConfigured = { message: 'Photo storage is not configured' }

/** For an object no Tank points at any more: failing to delete it must not fail the request. */
async function deleteUnused(key: string, logger: HttpContext['logger']) {
  try {
    await deletePhoto(key)
  } catch (err) {
    logger.error({ err, key }, 'Unused Photo object was not deleted')
  }
}

/**
 * A Tank's one Photo. The bytes go straight between the browser and S3 by
 * presigned URL (docs/design/hld.md → Add a photo). `ctx.tank` is the caller's.
 */
export default class PhotosController {
  /** POST /api/v1/tanks/:tankId/photo — a URL to upload to. Changes nothing yet. */
  async store({ request, response, tank }: HttpContext) {
    if (!photos.bucket) return response.serviceUnavailable(notConfigured)
    const { contentType, size } = createPhotoSchema.parse(request.body())
    return createUpload(tank.id, contentType, size)
  }

  /** PUT /api/v1/tanks/:tankId/photo — makes an uploaded object the Photo. Safe to repeat. */
  async update({ request, response, logger, tank, userId }: HttpContext) {
    if (!photos.bucket) return response.serviceUnavailable(notConfigured)
    const { key } = confirmPhotoSchema(tank.id).parse(request.body())

    const status = await headPhoto(key)
    // Usually just missing, but a broken bucket permission looks the same.
    if (status === 403) logger.warn({ key }, 'S3 answered 403 for an uploaded Photo')
    if (status !== 200) {
      return response.unprocessableEntity({ message: 'The upload did not arrive' })
    }

    // One atomic swap that returns the old key, so two confirms never delete the same Photo.
    const previous = await Tank.findOneAndUpdate(
      { _id: tank._id, userId },
      { photoKey: key },
      { returnDocument: 'before' }
    )
    if (!previous) {
      await deleteUnused(key, logger)
      return response.notFound({ message: 'Tank not found' })
    }
    if (previous.photoKey && previous.photoKey !== key) {
      await deleteUnused(previous.photoKey, logger)
    }
    return { photoUrl: await photoUrlFor(key) }
  }

  /** DELETE /api/v1/tanks/:tankId/photo — the Tank forgets it first, so no read shows a dead URL. */
  async destroy({ response, logger, tank, userId }: HttpContext) {
    if (!photos.bucket) return response.serviceUnavailable(notConfigured)
    const previous = await Tank.findOneAndUpdate(
      { _id: tank._id, userId },
      { $unset: { photoKey: 1 } },
      { returnDocument: 'before' }
    )
    if (previous?.photoKey) await deleteUnused(previous.photoKey, logger)
    return response.noContent()
  }
}
