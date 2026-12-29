import { Schema, model } from 'mongoose'
import { PARAMETERS } from '#models/parameters'

const waterTestSchema = new Schema(
  {
    tankId: { type: Schema.Types.ObjectId, required: true },
    userId: { type: Schema.Types.ObjectId, required: true },
    at: { type: String, required: true },
    readings: {
      type: Map,
      of: { type: Number, min: 0, validate: Number.isFinite },
      required: true,
      validate: (readings: Map<string, number>) =>
        readings.size > 0 && [...readings.keys()].every((key) => Object.hasOwn(PARAMETERS, key)),
    },
    note: { type: String },
  },
  { timestamps: true, collection: 'water_tests' }
)
waterTestSchema.index({ tankId: 1, at: -1 })

export const WaterTest = model('WaterTest', waterTestSchema)
