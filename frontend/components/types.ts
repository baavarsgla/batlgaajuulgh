export type VerificationStatus = "PENDING" | "VERIFIED" | "EXPIRED";

export interface HistoryRecord {
  id: string;
  orderId: string | null;
  sessionId: string;
  phone: string;
  status: VerificationStatus;
  callbackStatus: "PENDING" | "SENT" | "FAILED";
  createdAt: string;
  expiresAt: string | null;
  verifiedAt: string | null;
}
