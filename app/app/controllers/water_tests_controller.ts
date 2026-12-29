import { isObjectIdOrHexString } from 'mongoose'
import type { HttpContext } from '@adonisjs/core/http'
import { WaterTest } from '#models/water_test'
import { createWaterTestSchema, updateWaterTestSchema } from '#validators/water_test_validator'

export default class WaterTestsController {
  /** Newest day first, then creation order. Missing Readings stay absent. */
  async index({ tank, userId }: HttpContext) {
    return WaterTest.find({ tankId: tank._id, userId }).sort({ at: -1, _id: -1 })
  }

  async store({ request, response, tank, userId }: HttpContext) {
    const payload = createWaterTestSchema.parse(request.body())
    const waterTest = await WaterTest.create({ ...payload, tankId: tank._id, userId })
    return response.created(waterTest)
  }

  /** PATCH /api/v1/tanks/:tankId/water-tests/:id — supplied Readings replace the whole map. */
  async update({ request, response, params, tank, userId }: HttpContext) {
    if (!isObjectIdOrHexString(params.id))
      return response.notFound({ message: 'WaterTest not found' })
    const filter = { _id: params.id, tankId: tank._id, userId }
    // Missing and foreign entries are 404 even when the submitted body is invalid.
    if (!(await WaterTest.exists(filter)))
      return response.notFound({ message: 'WaterTest not found' })
    const payload = updateWaterTestSchema.parse(request.body())
    const updated = await WaterTest.findOneAndUpdate(
      filter,
      { $set: payload },
      { returnDocument: 'after', runValidators: true }
    )
    if (!updated) return response.notFound({ message: 'WaterTest not found' })
    return updated
  }

  /** DELETE /api/v1/tanks/:tankId/water-tests/:id */
  async destroy({ response, params, tank, userId }: HttpContext) {
    if (!isObjectIdOrHexString(params.id))
      return response.notFound({ message: 'WaterTest not found' })
    const removed = await WaterTest.findOneAndDelete({ _id: params.id, tankId: tank._id, userId })
    if (!removed) return response.notFound({ message: 'WaterTest not found' })
    return response.noContent()
  }
}
