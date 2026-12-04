import { Controller, Get, HttpStatus, Inject, ServiceUnavailableException } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import { AUTH_KV_STORE } from '../auth-kit.constants';
import { Public } from '../decorators/public.decorator';
import { ErrorResponseDto } from '../errors/error-response.dto';
import type { KeyValueStore } from '../redis/key-value-store.interface';
import { HealthResponseDto } from './health.dto';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly dataSource: DataSource,
    @Inject(AUTH_KV_STORE) private readonly kvStore: KeyValueStore,
  ) { }

  @Public()
  @Get()
  @ApiOperation({ summary: 'Liveness and readiness health check' })
  @ApiOkResponse({ type: HealthResponseDto })
  @ApiServiceUnavailableResponse({ type: ErrorResponseDto })
  async check(): Promise<HealthResponseDto> {
    const [dbUp, redisUp] = await Promise.all([this.checkDb(), this.checkRedis()]);

    const result: HealthResponseDto = {
      status: dbUp && redisUp ? 'ok' : 'degraded',
      db: { status: dbUp ? 'up' : 'down' },
      redis: { status: redisUp ? 'up' : 'down' },
      timestamp: new Date().toISOString(),
    };

    if (!dbUp || !redisUp) {
      throw new ServiceUnavailableException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        message: 'Service health check failed',
        details: [result],
      });
    }

    return result;
  }

  private async checkDb(): Promise<boolean> {
    try {
      await this.dataSource.query('SELECT 1');
      return true;
    } catch {
      return false;
    }
  }

  private async checkRedis(): Promise<boolean> {
    try {
      return await this.kvStore.ping();
    } catch {
      return false;
    }
  }
}
