import "server-only";

import { randomUUID } from "node:crypto";
import { getValue, setValue, updateValue } from "./firebase";
import {
  VerifyMnClient,
  type VerifySessionStatus,
} from "./verify-mn";

export type AuthVerificationPurpose =
  | "LOGIN"
  | "REGISTER"
  | "PHONE_CURRENT"
  | "PHONE_NEW";

export interface AuthVerificationRecord {
  id: string;
  purpose: AuthVerificationPurpose;
  ownerId: string | null;
  proofId: string | null;
  sessionId: string;
  phone: string;
  shortcode: string;
  text: string;
  smsUri: string;
  displayInstruction: string;
  status: VerifySessionStatus;
  remember: boolean;
  createdAt: string;
  expiresAt: string;
  verifiedAt: string | null;
  consumedAt: string | null;
}

function verificationPath(id: string) {
  return `authVerifications/${id}`;
}

export async function createAuthVerification(input: {
  phone: string;
  purpose: AuthVerificationPurpose;
  ownerId?: string;
  proofId?: string;
  remember?: boolean;
}) {
  const session = await new VerifyMnClient().createSession(input.phone);
  const record: AuthVerificationRecord = {
    id: randomUUID(),
    purpose: input.purpose,
    ownerId: input.ownerId ?? null,
    proofId: input.proofId ?? null,
    sessionId: session.sessionId,
    phone: session.phone,
    shortcode: session.shortcode,
    text: session.text,
    smsUri: session.smsUri,
    displayInstruction: session.displayInstruction,
    status: "PENDING",
    remember: Boolean(input.remember),
    createdAt: new Date().toISOString(),
    expiresAt: session.expiresAt,
    verifiedAt: null,
    consumedAt: null,
  };
  await setValue(verificationPath(record.id), record);
  return record;
}

export async function getAuthVerification(id: string) {
  return getValue<AuthVerificationRecord>(verificationPath(id));
}

export async function refreshAuthVerification(id: string) {
  const record = await getAuthVerification(id);
  if (!record || record.status !== "PENDING") return record;

  const upstream = await new VerifyMnClient().getSession(record.sessionId);
  const status =
    upstream.sessionStatus === "PENDING" &&
    Date.parse(upstream.expiresAt) <= Date.now()
      ? "EXPIRED"
      : upstream.sessionStatus;
  await updateValue(verificationPath(id), {
    status,
    expiresAt: upstream.expiresAt,
    verifiedAt: upstream.verifiedAt,
  });
  return getAuthVerification(id);
}

export async function consumeAuthVerification(id: string) {
  const record = await getAuthVerification(id);
  if (!record || record.consumedAt) return false;
  await updateValue(verificationPath(id), {
    consumedAt: new Date().toISOString(),
  });
  return true;
}

export function verificationResponse(record: AuthVerificationRecord) {
  return {
    verificationId: record.id,
    sessionId: record.sessionId,
    phone: record.phone,
    shortcode: record.shortcode,
    text: record.text,
    smsUri: record.smsUri,
    displayInstruction: record.displayInstruction,
    expiresAt: record.expiresAt,
    status: record.status,
  };
}
