import { randomUUID } from "node:crypto";
import {
  findValuesByChild,
  getValue,
  setValue,
  updateValue,
} from "./firebase";
import type {
  CreatedVerifySession,
  VerifySessionState,
  VerifySessionStatus,
} from "./verify-mn";

export interface VerificationRecord {
  id: string;
  ownerId: string;
  orderId: string | null;
  callbackToken: string;
  sessionId: string | null;
  phone: string;
  smsUri: string | null;
  displayInstruction: string | null;
  status: VerifySessionStatus;
  callbackStatus: "PENDING" | "SENT" | "FAILED";
  createdAt: string;
  expiresAt: string | null;
  verifiedAt: string | null;
  error: string | null;
}

function recordPath(recordId: string) {
  return `records/${recordId}`;
}

export async function createVerificationDraft(input: {
  ownerId: string;
  phone: string;
  orderId?: string;
}) {
  const record: VerificationRecord = {
    id: randomUUID(),
    ownerId: input.ownerId,
    orderId: input.orderId?.trim() || null,
    callbackToken: randomUUID(),
    sessionId: null,
    phone: input.phone,
    smsUri: null,
    displayInstruction: null,
    status: "PENDING",
    callbackStatus: "PENDING",
    createdAt: new Date().toISOString(),
    expiresAt: null,
    verifiedAt: null,
    error: null,
  };

  await setValue(recordPath(record.id), record);
  return record;
}

export async function linkVerificationSession(
  recordId: string,
  session: CreatedVerifySession,
) {
  const path = recordPath(recordId);
  if (!(await getValue<VerificationRecord>(path))) return null;

  await updateValue(path, {
    sessionId: session.sessionId,
    phone: session.phone,
    smsUri: session.smsUri,
    displayInstruction: session.displayInstruction,
    expiresAt: session.expiresAt,
  });
  return getValue<VerificationRecord>(path);
}

export async function updateVerificationState(
  recordId: string,
  state: VerifySessionState,
) {
  const path = recordPath(recordId);
  if (!(await getValue<VerificationRecord>(path))) return null;

  await updateValue(path, {
    status: state.sessionStatus,
    callbackStatus: state.callbackStatus,
    expiresAt: state.expiresAt,
    verifiedAt: state.verifiedAt,
  });
  return getValue<VerificationRecord>(path);
}

export async function markVerificationFailed(recordId: string, error: string) {
  const path = recordPath(recordId);
  if (!(await getValue<VerificationRecord>(path))) return;
  await updateValue(path, { error });
}

export async function findRecordBySessionId(sessionId: string) {
  const [record] = await findValuesByChild<VerificationRecord>(
    "records",
    "sessionId",
    sessionId,
  );
  return record ?? null;
}

export async function findRecordByCallbackToken(callbackToken: string) {
  const [record] = await findValuesByChild<VerificationRecord>(
    "records",
    "callbackToken",
    callbackToken,
  );
  return record ?? null;
}

export async function listVerificationRecords(ownerIds: string[]) {
  const recordGroups = await Promise.all(
    [...new Set(ownerIds)].map((ownerId) =>
      findValuesByChild<VerificationRecord>("records", "ownerId", ownerId),
    ),
  );
  const records = [
    ...new Map(
      recordGroups.flat().map((record) => [record.id, record]),
    ).values(),
  ];

  return records
    .filter((record) => Boolean(record.sessionId))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
