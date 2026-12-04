export const AUTH_EVENTS = {
  USER_REGISTERED: 'user.registered',
  USER_VERIFIED: 'user.verified',
  USER_LOGGED_IN: 'user.logged_in',
  USER_NEW_DEVICE_LOGIN: 'user.new_device_login',
  PASSWORD_RESET: 'password.reset',
  PASSWORD_CHANGED: 'password.changed',
  USER_DELETED: 'user.deleted',
} as const;

export interface UserRegisteredEvent {
  userId: string;
  email: string;
  createdAt: Date;
}

export interface UserVerifiedEvent {
  userId: string;
  email: string;
  verifiedAt: Date;
}

export interface UserLoggedInEvent {
  userId: string;
  sessionId: string;
  familyId: string;
  ip: string | null;
  userAgent: string | null;
  newDevice: boolean;
  timestamp: Date;
}

export interface UserNewDeviceLoginEvent {
  userId: string;
  deviceName: string;
  timestamp: Date;
}

export interface PasswordResetEvent {
  userId: string;
  timestamp: Date;
}

export interface PasswordChangedEvent {
  userId: string;
  timestamp: Date;
}

export interface UserDeletedEvent {
  userId: string;
  deletedAt: Date;
}
