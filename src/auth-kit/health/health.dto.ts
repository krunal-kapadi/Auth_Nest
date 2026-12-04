import { ApiProperty } from '@nestjs/swagger';

export class HealthCheckComponentDto {
  @ApiProperty({ example: 'up', enum: ['up', 'down'] })
  public status!: 'up' | 'down';
}

export class HealthResponseDto {
  @ApiProperty({ example: 'ok', enum: ['ok', 'degraded'] })
  public status!: 'ok' | 'degraded';

  @ApiProperty({ type: HealthCheckComponentDto })
  public db!: HealthCheckComponentDto;

  @ApiProperty({ type: HealthCheckComponentDto })
  public redis!: HealthCheckComponentDto;

  @ApiProperty({ example: '2026-12-04T09:00:00.000Z' })
  public timestamp!: string;
}
