import { z } from 'zod'
import { day } from '#validators/day_validator'
import { PARAMETERS } from '#models/parameters'

export const createWaterTestSchema = z.object({
  at: day,
  readings: z
    .strictObject(
      Object.fromEntries(Object.keys(PARAMETERS).map((key) => [key, z.number().min(0).optional()]))
    )
    .refine((readings) => Object.keys(readings).length > 0, 'Enter at least one Reading'),
  note: z.string().optional(),
})

export const updateWaterTestSchema = createWaterTestSchema
  .partial()
  .refine((payload) => Object.keys(payload).length > 0, {
    message: 'Provide at least one editable field',
  })
