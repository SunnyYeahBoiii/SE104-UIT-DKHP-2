import { Body, Controller, Headers, HttpCode, Post } from '@nestjs/common'

import { SepayService } from './sepay.service'

@Controller('webhooks')
export class SepayWebhookController {
  constructor(private readonly sepay: SepayService) {}

  @Post('sepay')
  @HttpCode(200)
  async receive(
    @Headers('authorization') authorization: string | undefined,
    @Body() body: unknown,
  ) {
    await this.sepay.receive(authorization, body)
    // SePay requires the same acknowledgement for new and repeated deliveries.
    return { success: true }
  }
}
