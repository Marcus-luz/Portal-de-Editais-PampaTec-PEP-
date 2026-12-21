import { Controller, Get, ServiceUnavailableException } from '@nestjs/common'
import { HealthService } from './health.service'

@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  getApplicationHealth() {
    return { status: 'ok' }
  }

  @Get('database')
  async getDatabaseHealth() {
    const isConnected = await this.healthService.isDatabaseConnected()
    if (!isConnected) {
      throw new ServiceUnavailableException({ status: 'unavailable' })
    }
    return { status: 'ok' }
  }
}
