import { z } from 'zod'

/** JPEG only: the client always re-encodes (docs/design/lld.md → Photo pipeline). */
export const createPhotoSchema = z.object({
  contentType: z.literal('image/jpeg'),
  size: z
    .number()
    .int()
    .min(1)
    .max(10 * 1024 * 1024),
})

/** Only a key this API could have issued for this very Tank. */
export const confirmPhotoSchema = (tankId: string) =>
  z.object({ key: z.string().regex(new RegExp(`^tanks/${tankId}/[0-9a-f-]{36}\\.jpg$`)) })
