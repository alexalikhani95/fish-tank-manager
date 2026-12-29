import type { HttpContext } from '@adonisjs/core/http'
import { WaterTest } from '#models/water_test'
import { createWaterTestSchema } from '#validators/water_test_validator'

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
}
