import {
  createHash,
  randomBytes,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import {
  getValue,
  removeValue,
  setValue,
  setValueIfAbsent,
} from "./firebase";
import { normalizePhone } from "./verify-mn";

export const AUTH_COOKIE_NAME = "verify_dashboard_session";
export const AUTH_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 60 * 60 * 8,
};
export const AUTH_REMEMBER_COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

const scryptAsync = promisify(scrypt);
const PASSWORD_KEY_LENGTH = 64;

export interface AuthUser {
  id: string;
  username: string;
  phone: string | null;
  blocked: boolean;
}

interface AuthSession {
  userId?: string;
  username: string;
  phone?: string | null;
  createdAt: number;
  expiresAt: number;
}

interface UserRecord {
  id: string;
  username: string;
  normalizedUsername: string;
  passwordHash: string;
  passwordSalt: string;
  passwordAlgorithm: "scrypt-v1";
  createdAt: string;
}

interface PhoneUserRecord {
  id: string;
  username: string;
  phone: string;
  createdAt: string;
  updatedAt: string;
  blocked?: boolean;
  blockedAt?: string | null;
}

interface PhoneIndexRecord {
  userId: string;
  createdAt: string;
}

function safeEqual(leftBuffer: Buffer, rightBuffer: Buffer) {
  return (
    leftBuffer.length === rightBuffer.length &&
    timingSafeEqual(leftBuffer, rightBuffer)
  );
}

function safeEqualText(left: string, right: string) {
  return safeEqual(Buffer.from(left), Buffer.from(right));
}

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function normalizeUsername(username: string) {
  return username.trim().toLocaleLowerCase("mn-MN");
}

export function validateUsername(username: string) {
  const normalized = normalizeUsername(username);
  if (normalized.length < 3 || normalized.length > 32) {
    return "Нэвтрэх нэр 3-32 тэмдэгт байна.";
  }
  if (!/^[\p{L}\p{N}._-]+$/u.test(normalized)) {
    return "Нэвтрэх нэрэнд үсэг, тоо, цэг, зураас ашиглана уу.";
  }
  return null;
}

export function validatePassword(password: string) {
  if (password.length < 8) return "Нууц үг хамгийн багадаа 8 тэмдэгт байна.";
  if (password.length > 128) return "Нууц үг 128 тэмдэгтээс урт байж болохгүй.";
  return null;
}

export function userIdForUsername(username: string) {
  return createHash("sha256")
    .update(normalizeUsername(username))
    .digest("hex");
}

function sessionPath(token: string) {
  return `authSessions/${hashToken(token)}`;
}

function userPath(userId: string) {
  return `users/${userId}`;
}

function phoneUserPath(userId: string) {
  return `phoneUsers/${userId}`;
}

function phoneIndexPath(phone: string) {
  return `phoneAccounts/${phone}`;
}

function userIdForPhone(phone: string) {
  return createHash("sha256").update(`phone:${phone}`).digest("hex");
}

async function derivePasswordHash(password: string, salt: string) {
  return (await scryptAsync(
    password,
    salt,
    PASSWORD_KEY_LENGTH,
  )) as Buffer;
}

async function createSession(user: AuthUser, maxAge = AUTH_COOKIE_OPTIONS.maxAge) {
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  await setValue(sessionPath(token), {
    userId: user.id,
    username: user.username,
    phone: user.phone,
    createdAt: now,
    expiresAt: now + maxAge * 1_000,
  } satisfies AuthSession);
  return token;
}

async function findUser(username: string) {
  const normalizedUsername = normalizeUsername(username);
  if (!normalizedUsername) return null;
  return getValue<UserRecord>(
    userPath(userIdForUsername(normalizedUsername)),
  );
}

function getLegacyUser(username: string, password: string): AuthUser | null {
  const expectedUsername = process.env.APP_LOGIN_USERNAME ?? "20030330";
  const expectedPassword = process.env.APP_LOGIN_PASSWORD ?? "Batuka2003@";

  if (
    !safeEqualText(normalizeUsername(username), normalizeUsername(expectedUsername)) ||
    !safeEqualText(password, expectedPassword)
  ) {
    return null;
  }

  return {
    id: userIdForUsername(expectedUsername),
    username: expectedUsername,
    phone: null,
    blocked: false,
  };
}

export async function createAuthSession(username: string, password: string) {
  const userRecord = await findUser(username);
  let user: AuthUser | null = null;

  if (userRecord) {
    const actualHash = await derivePasswordHash(
      password,
      userRecord.passwordSalt,
    );
    const expectedHash = Buffer.from(userRecord.passwordHash, "base64");
    if (safeEqual(actualHash, expectedHash)) {
      user = {
        id: userRecord.id,
        username: userRecord.username,
        phone: null,
        blocked: false,
      };
    }
  } else {
    user = getLegacyUser(username, password);
  }

  if (!user) return null;
  return { token: await createSession(user), user };
}

export async function registerAuthUser(username: string, password: string) {
  const normalizedUsername = normalizeUsername(username);
  const legacyUsername = process.env.APP_LOGIN_USERNAME ?? "20030330";
  if (normalizedUsername === normalizeUsername(legacyUsername)) {
    return null;
  }

  const id = userIdForUsername(normalizedUsername);
  const passwordSalt = randomBytes(16).toString("base64");
  const passwordHash = (
    await derivePasswordHash(password, passwordSalt)
  ).toString("base64");
  const userRecord: UserRecord = {
    id,
    username: username.trim(),
    normalizedUsername,
    passwordHash,
    passwordSalt,
    passwordAlgorithm: "scrypt-v1",
    createdAt: new Date().toISOString(),
  };

  const created = await setValueIfAbsent(userPath(id), userRecord);
  if (!created) return null;

  const user = {
    id,
    username: userRecord.username,
    phone: null,
    blocked: false,
  };
  try {
    return { token: await createSession(user), user };
  } catch (error) {
    try {
      await removeValue(userPath(id));
    } catch (cleanupError) {
      console.error("[firebase] Failed to roll back user registration", {
        userId: id,
        cleanupError,
      });
    }
    throw error;
  }
}

export async function destroyAuthSession(token?: string) {
  if (token) await removeValue(sessionPath(token));
}

export async function findPhoneUser(phoneInput: string) {
  const phone = normalizePhone(phoneInput);
  const index = await getValue<PhoneIndexRecord>(phoneIndexPath(phone));
  if (!index) return null;

  const record = await getValue<PhoneUserRecord>(
    phoneUserPath(index.userId),
  );
  if (!record || record.phone !== phone) return null;

  return {
    id: record.id,
    username: record.username,
    phone: record.phone,
    blocked: Boolean(record.blocked),
  } satisfies AuthUser;
}

export async function registerPhoneUser(phoneInput: string) {
  const phone = normalizePhone(phoneInput);
  const existing = await findPhoneUser(phone);
  if (existing) return existing;

  const id = userIdForPhone(phone);
  const now = new Date().toISOString();
  const claimed = await setValueIfAbsent(phoneIndexPath(phone), {
    userId: id,
    createdAt: now,
  } satisfies PhoneIndexRecord);
  if (!claimed) return findPhoneUser(phone);

  const record: PhoneUserRecord = {
    id,
    username: phone,
    phone,
    blocked: false,
    createdAt: now,
    updatedAt: now,
  };
  await setValue(phoneUserPath(id), record);
  return {
    id: record.id,
    username: record.username,
    phone: record.phone,
    blocked: Boolean(record.blocked),
  } satisfies AuthUser;
}

export async function createPhoneAuthSession(user: AuthUser, remember = false) {
  const maxAge = remember
    ? AUTH_REMEMBER_COOKIE_MAX_AGE
    : AUTH_COOKIE_OPTIONS.maxAge;
  return { token: await createSession(user, maxAge), user, maxAge };
}

export async function changePhoneForUser(
  user: AuthUser,
  newPhoneInput: string,
) {
  const newPhone = normalizePhone(newPhoneInput);
  const existing = await findPhoneUser(newPhone);
  if (existing && existing.id !== user.id) return null;

  const now = new Date().toISOString();
  if (!existing) {
    const claimed = await setValueIfAbsent(phoneIndexPath(newPhone), {
      userId: user.id,
      createdAt: now,
    } satisfies PhoneIndexRecord);
    if (!claimed) return null;
  }

  const previous = await getValue<PhoneUserRecord>(phoneUserPath(user.id));
  await setValue(phoneUserPath(user.id), {
    id: user.id,
    username: newPhone,
    phone: newPhone,
    blocked: Boolean(user.blocked),
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
  } satisfies PhoneUserRecord);

  if (user.phone && user.phone !== newPhone) {
    const oldIndex = await getValue<PhoneIndexRecord>(
      phoneIndexPath(user.phone),
    );
    if (oldIndex?.userId === user.id) {
      await removeValue(phoneIndexPath(user.phone));
    }
  }

  return {
    id: user.id,
    username: newPhone,
    phone: newPhone,
    blocked: Boolean(user.blocked),
  } satisfies AuthUser;
}

export async function getCurrentUser() {
  const token = (await cookies()).get(AUTH_COOKIE_NAME)?.value;
  if (!token) return null;

  const session = await getValue<AuthSession>(sessionPath(token));
  if (!session || session.expiresAt <= Date.now()) {
    await removeValue(sessionPath(token));
    return null;
  }

  const id = session.userId ?? userIdForUsername(session.username);
  const phoneUser = await getValue<PhoneUserRecord>(phoneUserPath(id));
  if (phoneUser) {
    if (phoneUser.blocked) {
      await removeValue(sessionPath(token));
      return null;
    }
    return {
      id: phoneUser.id,
      username: phoneUser.username,
      phone: phoneUser.phone,
      blocked: false,
    } satisfies AuthUser;
  }

  return {
    id,
    username: session.username,
    phone: session.phone ?? null,
    blocked: false,
  } satisfies AuthUser;
}
