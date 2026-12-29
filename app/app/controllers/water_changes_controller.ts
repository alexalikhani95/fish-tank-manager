import { isObjectIdOrHexString } from 'mongoose'
import type { HttpContext } from '@adonisjs/core/http'
import { WaterChange } from '#models/water_change'
import {
  createWaterChangeSchema,
  updateWaterChangeSchema,
} from '#validators/water_change_validator'

/**
 * The Tank middleware has already loaded the caller's Tank. Child queries still
 * filter on both ids (docs/design/lld.md → Ownership check).
 */
export default class WaterChangesController {
  /** GET /api/v1/tanks/:tankId/water-changes — newest day first, then newest entry. */
  async index({ tank, userId }: HttpContext) {
    return WaterChange.find({ tankId: tank._id, userId }).sort({ at: -1, _id: -1 })
  }

  /** POST /api/v1/tanks/:tankId/water-changes */
  async store({ request, response, tank, userId }: HttpContext) {
    const payload = createWaterChangeSchema.parse(request.body())
    const waterChange = await WaterChange.create({ ...payload, tankId: tank._id, userId })
    return response.created(waterChange)
  }

  /** PATCH /api/v1/tanks/:tankId/water-changes/:id */
  async update({ request, response, params, tank, userId }: HttpContext) {
    if (!isObjectIdOrHexString(params.id))
      return response.notFound({ message: 'WaterChange not found' })
    const filter = { _id: params.id, tankId: tank._id, userId }
    // Missing and foreign entries are 404 even when the submitted body is invalid.
    if (!(await WaterChange.exists(filter)))
      return response.notFound({ message: 'WaterChange not found' })
    const payload = updateWaterChangeSchema.parse(request.body())
    const updated = await WaterChange.findOneAndUpdate(
      filter,
      { $set: payload },
      { returnDocument: 'after', runValidators: true }
    )
    if (!updated) return response.notFound({ message: 'WaterChange not found' })
    return updated
  }

  /** DELETE /api/v1/tanks/:tankId/water-changes/:id */
  async destroy({ response, params, tank, userId }: HttpContext) {
    if (!isObjectIdOrHexString(params.id))
      return response.notFound({ message: 'WaterChange not found' })
    const removed = await WaterChange.findOneAndDelete({ _id: params.id, tankId: tank._id, userId })
    if (!removed) return response.notFound({ message: 'WaterChange not found' })
    return response.noContent()
  }
}
