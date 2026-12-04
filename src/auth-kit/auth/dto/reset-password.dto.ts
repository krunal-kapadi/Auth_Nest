import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsString } from 'class-validator';

export class ResetPasswordDto {
  @ApiProperty({ example: 'user@example.com' })
  @IsEmail()
  public email!: string;

  @ApiProperty({ example: '123456' })
  @IsString()
  @IsNotEmpty()
  public otp!: string;

  @ApiProperty({ example: 'NewStrongP@ssw0rd!' })
  @IsString()
  @IsNotEmpty()
  public newPassword!: string;
}
