import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class ConfirmChangeEmailDto {
  @ApiProperty({ example: '123456' })
  @IsString()
  @IsNotEmpty()
  public otp!: string;
}
