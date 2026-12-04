import { Inject, Injectable } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import { DataSource, MoreThan } from 'typeorm';
import { AUTH_KIT_OPTIONS } from '../auth-kit.constants';
import type { ResolvedAuthKitOptions } from '../auth-kit.options';
import { RefreshToken } from '../tokens/refresh-token.entity';
import { LoginAttempt } from './login-attempt.entity';

export interface DeviceInfo {
  fingerprint: string;
  deviceName: string;
  approxLocation: string;
}

@Injectable()
export class DeviceFingerprintService {
  constructor(
    @Inject(AUTH_KIT_OPTIONS)
    private readonly options: ResolvedAuthKitOptions,
    private readonly dataSource: DataSource,
  ) { }

  compute(userAgent: string | null | undefined, ip: string | null | undefined): DeviceInfo {
    const uaInfo = this.parseUserAgent(userAgent ?? '');
    const subnet = this.extractSubnet(ip ?? '');
    const secret = this.options.deviceFingerprint.secret ?? this.options.otp.pepper;

    const fingerprint = createHmac('sha256', secret)
      .update(`${uaInfo.normalized}|${subnet}`)
      .digest('hex');

    return {
      fingerprint,
      deviceName: uaInfo.displayName,
      approxLocation: subnet || 'unknown network',
    };
  }

  async isNewDevice(userId: string, fingerprint: string): Promise<boolean> {
    const lookbackMs = this.options.deviceFingerprint.lookbackDays * 24 * 60 * 60 * 1000;
    const since = new Date(Date.now() - lookbackMs);

    try {
      const refreshRepo = this.dataSource.getRepository(RefreshToken);
      const recentTokens = await refreshRepo.find({
        where: {
          userId,
          createdAt: MoreThan(since),
        },
      });

      const attemptRepo = this.dataSource.getRepository(LoginAttempt);
      const priorSuccessAttempts = await attemptRepo.count({
        where: {
          userId,
          success: true,
          createdAt: MoreThan(since),
        },
      });

      if (recentTokens.length === 0 && priorSuccessAttempts === 0) {
        return false;
      }

      return !recentTokens.some((t) => t.deviceFingerprint === fingerprint);
    } catch {
      return false;
    }
  }

  private parseUserAgent(ua: string): { normalized: string; displayName: string } {
    if (!ua) {
      return { normalized: 'unknown|0|unknown', displayName: 'Unknown device' };
    }

    let browser = 'Unknown';
    let major = '0';
    const edge = /Edg\/(\d+)/.exec(ua);
    const chrome = /Chrome\/(\d+)/.exec(ua);
    const firefox = /Firefox\/(\d+)/.exec(ua);
    const safari = /Version\/(\d+).*Safari/.exec(ua);

    if (edge?.[1]) {
      browser = 'Edge';
      major = edge[1];
    } else if (chrome?.[1]) {
      browser = 'Chrome';
      major = chrome[1];
    } else if (firefox?.[1]) {
      browser = 'Firefox';
      major = firefox[1];
    } else if (safari?.[1]) {
      browser = 'Safari';
      major = safari[1];
    }

    let os = 'Unknown OS';
    if (/Windows/i.test(ua)) {
      os = 'Windows';
    } else if (/Macintosh|Mac OS X/i.test(ua)) {
      os = 'macOS';
    } else if (/Android/i.test(ua)) {
      os = 'Android';
    } else if (/iPhone|iPad|iOS/i.test(ua)) {
      os = 'iOS';
    } else if (/Linux/i.test(ua)) {
      os = 'Linux';
    }

    return {
      normalized: `${browser.toLowerCase()}|${major}|${os.toLowerCase()}`,
      displayName: `${browser} ${major} on ${os}`,
    };
  }

  private extractSubnet(rawIp: string): string {
    const ip = rawIp.startsWith('::ffff:') ? rawIp.slice(7) : rawIp;
    const version = isIP(ip);
    if (this.options.deviceFingerprint.mode === 'exact') {
      return ip;
    }
    if (version === 4) {
      const parts = ip.split('.');
      return parts.length === 4 ? `${parts[0] ?? '0'}.${parts[1] ?? '0'}.${parts[2] ?? '0'}.0/24` : ip;
    }
    if (version === 6) {
      const parts = ip.split(':').slice(0, 3);
      return `${parts.join(':')}::/48`;
    }
    return '';
  }
}
