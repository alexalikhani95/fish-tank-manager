import { randomUUID } from 'node:crypto'
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import type { HttpContext } from '@adonisjs/core/http'
import env from '#start/env'

/** The bucket, or undefined when photos are off. An object so tests can switch it off. */
export const photos = { bucket: env.get('PHOTOS_BUCKET') }

// Region and credentials come from the environment (Lambda supplies both).
// WHEN_REQUIRED: the default signs a checksum of an empty body into the upload URL.
const s3 = new S3Client({ requestChecksumCalculation: 'WHEN_REQUIRED' })

const object = (key: string) => ({ Bucket: photos.bucket, Key: key })

/**
 * A fresh key each time, so an upload can never damage the current Photo. The
 * URL only accepts exactly this size and type.
 */
export async function createUpload(tankId: string, contentType: string, size: number) {
  const key = `tanks/${tankId}/${randomUUID()}.jpg`
  const uploadUrl = await getSignedUrl(
    s3,
    new PutObjectCommand({ ...object(key), ContentType: contentType, ContentLength: size }),
    // The presigner leaves content-type unsigned unless told otherwise.
    { expiresIn: 5 * 60, signableHeaders: new Set(['content-type']) }
  )
  return { uploadUrl, key }
}

/** A presigned GET for up to an hour, or null with no Photo or no bucket. */
export async function photoUrlFor(key: string | null | undefined) {
  if (!key || !photos.bucket) return null
  return getSignedUrl(s3, new GetObjectCommand(object(key)), { expiresIn: 60 * 60 })
}

/**
 * The status S3 gives for the object: 200, 403 or 404. Without list permission a
 * missing object is a 403, so both mean "not there". Anything else throws.
 */
export async function headPhoto(key: string): Promise<number> {
  try {
    await s3.send(new HeadObjectCommand(object(key)))
    return 200
  } catch (error) {
    const status = error instanceof S3ServiceException && error.$metadata.httpStatusCode
    if (status === 403 || status === 404) return status
    throw error
  }
}

/** Succeeds when the object is already gone. */
export async function deletePhoto(key: string) {
  await s3.send(new DeleteObjectCommand(object(key)))
}

/** For an object no Tank points at any more: failing to delete it must not fail the request. */
export async function deleteUnused(key: string, logger: HttpContext['logger']) {
  try {
    await deletePhoto(key)
  } catch (err) {
    logger.error({ err, key }, 'Unused Photo object was not deleted')
  }
}
