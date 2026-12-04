import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { BaseRegisterDto } from '@myscope/nestjs-auth-kit';

export class AppRegisterDto extends BaseRegisterDto {
  @ApiPropertyOptional({ example: 'Krunal K' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  public fullName?: string;
}
