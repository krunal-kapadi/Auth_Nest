import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsString } from 'class-validator';

export class ChangeEmailDto {
  @ApiProperty({ example: 'new-email@example.com' })
  @IsEmail()
  public newEmail!: string;

  @ApiProperty({ example: 'CurrentP@ssw0rd!' })
  @IsString()
  @IsNotEmpty()
  public currentPassword!: string;
}
