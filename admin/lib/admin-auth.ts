import "server-only";

import {
  createHash,
  createHmac,
  randomBytes,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { getValue, setValueIfAbsent } from "./firebase";

export const ADMIN_COOKIE = "verify_admin_session";
export const ADMIN_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "strict" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 60 * 60 * 8,
};

interface AdminPayload {
  username: string;
  expiresAt: number;
}

interface AdminAccountRecord {
  id: string;
  username: string;
  normalizedUsername: string;
  passwordHash: string;
  passwordSalt: string;
  passwordAlgorithm: "scrypt-v1";
  createdAt: string;
  updatedAt: string;
}

const scryptAsync = promisify(scrypt);
const PASSWORD_KEY_LENGTH = 64;

function secret() {
  return (
    process.env.ADMIN_SESSION_SECRET ??
    process.env.ADMIN_LOGIN_PASSWORD ??
    process.env.APP_LOGIN_PASSWORD ??
    "change-admin-session-secret"
  );
}

function sign(payload: string) {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

function safeEqualBuffer(left: Buffer, right: Buffer) {
  return left.length === right.length && timingSafeEqual(left, right);
}

function safeEqualText(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return safeEqualBuffer(a, b);
}

export function normalizeAdminUsername(username: string) {
  return username.trim().toLocaleLowerCase("mn-MN");
}

export function validateAdminUsername(username: string) {
  const normalized = normalizeAdminUsername(username);
  if (normalized.length < 3 || normalized.length > 32) {
    return "Нэвтрэх нэр 3-32 тэмдэгттэй байна.";
  }
  if (!/^[\p{L}\p{N}._-]+$/u.test(normalized)) {
    return "Нэвтрэх нэрэнд үсэг, тоо, цэг, доогуур зураас эсвэл зураас ашиглана уу.";
  }
  return null;
}

export function validateAdminPassword(password: string) {
  if (password.length < 8) {
    return "Нууц үг хамгийн багадаа 8 тэмдэгттэй байна.";
  }
  if (password.length > 128) {
    return "Нууц үг 128 тэмдэгтээс урт байж болохгүй.";
  }
  return null;
}

function adminIdForUsername(username: string) {
  return createHash("sha256")
    .update(normalizeAdminUsername(username))
    .digest("hex");
}

function adminAccountPath(username: string) {
  return `adminAccounts/${adminIdForUsername(username)}`;
}

async function derivePasswordHash(password: string, salt: string) {
  return (await scryptAsync(
    password,
    salt,
    PASSWORD_KEY_LENGTH,
  )) as Buffer;
}

function createSignedAdminSession(username: string) {
  const payload: AdminPayload = {
    username,
    expiresAt: Date.now() + ADMIN_COOKIE_OPTIONS.maxAge * 1_000,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${encoded}.${sign(encoded)}`;
}

function createEnvAdminSession(username: string, password: string) {
  const expectedUsername = process.env.ADMIN_LOGIN_USERNAME ?? "admin";
  const expectedPassword =
    process.env.ADMIN_LOGIN_PASSWORD ?? process.env.APP_LOGIN_PASSWORD;
  if (!expectedPassword) return null;
  if (
    !safeEqualText(username.trim(), expectedUsername) ||
    !safeEqualText(password, expectedPassword)
  ) {
    return null;
  }

  return createSignedAdminSession(expectedUsername);
}

export async function createAdminSession(username: string, password: string) {
  const envSession = createEnvAdminSession(username, password);
  if (envSession) return envSession;

  const normalizedUsername = normalizeAdminUsername(username);
  if (!normalizedUsername) return null;

  const record = await getValue<AdminAccountRecord>(
    adminAccountPath(normalizedUsername),
  );
  if (!record) return null;

  const actualHash = await derivePasswordHash(password, record.passwordSalt);
  const expectedHash = Buffer.from(record.passwordHash, "base64");
  if (!safeEqualBuffer(actualHash, expectedHash)) return null;

  return createSignedAdminSession(record.username);
}

export async function registerAdminAccount(username: string, password: string) {
  const normalizedUsername = normalizeAdminUsername(username);
  const expectedUsername = process.env.ADMIN_LOGIN_USERNAME ?? "admin";

  if (normalizedUsername === normalizeAdminUsername(expectedUsername)) {
    return null;
  }

  const id = adminIdForUsername(normalizedUsername);
  const passwordSalt = randomBytes(16).toString("base64");
  const passwordHash = (
    await derivePasswordHash(password, passwordSalt)
  ).toString("base64");
  const now = new Date().toISOString();
  const record: AdminAccountRecord = {
    id,
    username: username.trim(),
    normalizedUsername,
    passwordHash,
    passwordSalt,
    passwordAlgorithm: "scrypt-v1",
    createdAt: now,
    updatedAt: now,
  };

  const created = await setValueIfAbsent(adminAccountPath(normalizedUsername), record);
  if (!created) return null;

  return {
    token: createSignedAdminSession(record.username),
    username: record.username,
  };
}

export async function getAdminSession() {
  const token = (await cookies()).get(ADMIN_COOKIE)?.value;
  if (!token) return null;
  const [encoded, signature] = token.split(".");
  if (!encoded || !signature || !safeEqualText(signature, sign(encoded))) {
    return null;
  }
  try {
    const payload = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8"),
    ) as AdminPayload;
    return payload.expiresAt > Date.now() ? payload : null;
  } catch {
    return null;
  }
}
