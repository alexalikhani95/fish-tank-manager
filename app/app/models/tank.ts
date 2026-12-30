import { Schema, model } from 'mongoose'

/**
 * A Tank belongs to exactly one User and is the aggregate root for its
 * WaterChanges and WaterTests — see CONTEXT.md.
 *
 * Photo, fish and plants follow in their own tickets (PLAN.md Phase 1).
 */
const tankSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true, index: true },
    name: { type: String, required: true, trim: true },
    // Same rule as the Zod schema and lld.md: any volume above zero.
    volumeLitres: { type: Number, required: true, validate: (litres: number) => litres > 0 },
    // The defaults also fill Tanks stored before these fields existed, on read.
    brand: { type: String, trim: true, default: '' },
    model: { type: String, trim: true, default: '' },
  },
  { timestamps: true }
)

export const Tank = model('Tank', tankSchema)
