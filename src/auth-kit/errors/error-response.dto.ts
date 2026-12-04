import { ApiProperty } from '@nestjs/swagger';
import { AuthErrorCode } from './auth-error-code.enum';

export class ErrorResponseDto {
  @ApiProperty({ example: 401 })
  public statusCode!: number;

  @ApiProperty({ enum: AuthErrorCode, example: AuthErrorCode.AUTH_INVALID_CREDENTIALS })
  public code!: AuthErrorCode;

  @ApiProperty({ example: 'Invalid credentials' })
  public message!: string;

  @ApiProperty({ example: '7c9e6679-7425-40de-944b-e07fc1f90ae7' })
  public requestId!: string;

  @ApiProperty({ example: '2026-12-04T09:00:00.000Z' })
  public timestamp!: string;

  @ApiProperty({ type: [Object], example: [] })
  public details!: unknown[];
}

export class SuccessEnvelopeDto {
  @ApiProperty()
  public data!: unknown;

  @ApiProperty({ example: '7c9e6679-7425-40de-944b-e07fc1f90ae7' })
  public requestId!: string;
}
