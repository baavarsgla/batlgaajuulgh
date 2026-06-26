import {
  findRecordBySessionId,
  updateVerificationState,
} from "./verification-store";
import { VerifyMnClient } from "./verify-mn";

export async function refreshVerification(sessionId: string) {
  const record = await findRecordBySessionId(sessionId);
  if (!record) return null;

  const upstreamState = await new VerifyMnClient().getSession(sessionId);
  const state =
    upstreamState.sessionStatus === "PENDING" &&
    Date.parse(upstreamState.expiresAt) <= Date.now()
      ? { ...upstreamState, sessionStatus: "EXPIRED" as const }
      : upstreamState;
  return updateVerificationState(record.id, state);
}
