import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class ChangePasswordDto {
  @ApiProperty({ example: 'CurrentP@ssw0rd!' })
  @IsString()
  @IsNotEmpty()
  public currentPassword!: string;

  @ApiProperty({ example: 'NewStrongP@ssw0rd!' })
  @IsString()
  @IsNotEmpty()
  public newPassword!: string;
}
