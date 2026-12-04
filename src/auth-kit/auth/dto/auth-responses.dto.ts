import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { UserProfile } from '../../users/users.service';

export class RegisterResponseDto {
  @ApiProperty({
    example: 'If the account can be created, a verification message will be sent.',
  })
  public message!: string;
}

export class UserProfileDto implements UserProfile {
  [key: string]: unknown;

  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  public id!: string;

  @ApiProperty({ example: 'user@example.com' })
  public email!: string;

  @ApiPropertyOptional({ example: 'john_doe', nullable: true })
  public username!: string | null;

  @ApiPropertyOptional({ example: '+919876543210', nullable: true })
  public phone!: string | null;

  @ApiProperty({ example: true })
  public isVerified!: boolean;

  @ApiPropertyOptional({ nullable: true })
  public verifiedAt!: Date | null;

  @ApiProperty()
  public createdAt!: Date;

  @ApiProperty()
  public updatedAt!: Date;
}

export class LoginResponseDto {
  @ApiPropertyOptional({ example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' })
  public accessToken?: string;

  @ApiPropertyOptional({ example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' })
  public refreshToken?: string;

  @ApiPropertyOptional({ example: '15m' })
  public expiresIn?: string;

  @ApiProperty({ example: 'Bearer' })
  public tokenType!: 'Bearer';

  @ApiProperty({ type: UserProfileDto })
  public user!: UserProfile;
}

export class ActiveSessionDto {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  public id!: string;

  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440001' })
  public familyId!: string;

  @ApiPropertyOptional({ nullable: true })
  public userAgent!: string | null;

  @ApiPropertyOptional({ nullable: true })
  public ip!: string | null;

  @ApiPropertyOptional({ nullable: true })
  public lastUsedAt!: Date | null;

  @ApiProperty()
  public createdAt!: Date;

  @ApiProperty()
  public expiresAt!: Date;
}

export class SessionsListResponseDto {
  @ApiProperty({ type: [ActiveSessionDto] })
  public sessions!: ActiveSessionDto[];
}

export class MeResponseDto {
  @ApiProperty({ type: UserProfileDto })
  public user!: UserProfile;
}

export class MessageResponseDto {
  @ApiProperty({ example: 'Operation completed successfully.' })
  public message!: string;
}
