import { Schema, model } from 'mongoose'

/**
 * A Tank belongs to exactly one User and is the aggregate root for its
 * WaterChanges and WaterTests — see CONTEXT.md.
 */
const tankSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true, index: true },
    name: { type: String, required: true, trim: true },
    // Same rule as the Zod schema and lld.md: any volume above zero.
    volumeLitres: { type: Number, required: true, validate: (litres: number) => litres > 0 },
    // The defaults (`[]` for arrays) also fill Tanks stored before these fields existed, on read.
    brand: { type: String, trim: true, default: '' },
    model: { type: String, trim: true, default: '' },
    // Parts of the Tank, not records of their own: no _id.
    fish: [
      new Schema(
        {
          name: { type: String, required: true, trim: true },
          count: { type: Number, required: true, min: 1, validate: Number.isInteger },
        },
        { _id: false }
      ),
    ],
    plants: [new Schema({ name: { type: String, required: true, trim: true } }, { _id: false })],
    // S3 object key of the Photo, set only by the photo routes.
    photoKey: String,
  },
  { timestamps: true }
)

// The one place that keeps photoKey inside the API: every reply goes through toJSON.
tankSchema.set('toJSON', {
  transform: (_tank, json: { photoKey?: unknown }) => {
    delete json.photoKey
  },
})

export const Tank = model('Tank', tankSchema)
