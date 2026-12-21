import { ServiceUnavailableException } from '@nestjs/common'
import { HealthController } from './health.controller'
import type { HealthService } from './health.service'

describe('HealthController', () => {
  function createController(databaseConnected: boolean) {
    const healthService = {
      isDatabaseConnected: async () => databaseConnected,
    } as HealthService
    return new HealthController(healthService)
  }

  it('informa que a aplicação está no ar', () => {
    expect(createController(true).getApplicationHealth()).toEqual({
      status: 'ok',
    })
  })

  it('informa que o banco está acessível', async () => {
    await expect(createController(true).getDatabaseHealth()).resolves.toEqual({
      status: 'ok',
    })
  })

  it('lança 503 quando o banco está inacessível', async () => {
    await expect(createController(false).getDatabaseHealth()).rejects.toThrow(
      ServiceUnavailableException,
    )
  })
})
