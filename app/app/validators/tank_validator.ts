import { z } from 'zod'

// "" clears it.
const optionalText = z.string().trim().max(80).optional()
const name = z.string().trim().min(1).max(80)

/**
 * Volume is always litres here. The client converts from the User's preferred
 * unit before submitting — the API only ever stores canonical units
 * (docs/design/hld.md → Units).
 */
export const createTankSchema = z.object({
  name,
  volumeLitres: z.number().positive(),
  brand: optionalText,
  model: optionalText,
  // Rows are strict on create too: a misspelled key inside one must not vanish.
  fish: z
    .array(z.strictObject({ name, count: z.number().int().min(1).max(9999) }))
    .max(100)
    .optional(),
  plants: z.array(z.strictObject({ name })).max(100).optional(),
})

// Strict, and at least one field: a misspelled key must be a 400, not a silent no-op 200.
export const updateTankSchema = createTankSchema
  .partial()
  .strict()
  .refine((fields) => Object.keys(fields).length > 0, 'Send at least one field to change')
