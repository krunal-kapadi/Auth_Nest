import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class DeleteAccountDto {
  @ApiProperty({ example: 'CurrentP@ssw0rd!' })
  @IsString()
  @IsNotEmpty()
  public currentPassword!: string;
}
