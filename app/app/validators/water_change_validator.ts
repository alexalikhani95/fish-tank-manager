import { z } from 'zod'
import { day } from '#validators/day_validator'

/**
 * Unknown keys are stripped, like the Tank create schema, so a forged `tankId`
 * or `userId` never reaches the model. The note is kept exactly as sent:
 * empty and whitespace-only notes are valid, null is not.
 */
export const createWaterChangeSchema = z.object({
  at: day,
  percent: z.number().int().min(1).max(100),
  note: z.string().optional(),
})

export const updateWaterChangeSchema = createWaterChangeSchema
  .partial()
  .refine((payload) => Object.keys(payload).length > 0, {
    message: 'Provide at least one editable field',
  })
