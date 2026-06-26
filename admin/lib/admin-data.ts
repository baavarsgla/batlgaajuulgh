import "server-only";

import { getValue, removeValue, setValue, updateValue } from "./firebase";
import {
  ensureCurrentSalaryRun,
  getSalaryLedgerMap,
  SALARY_PER_VERIFICATION,
} from "./salary";

interface PhoneUserRecord {
  id: string;
  username: string;
  phone: string;
  createdAt: string;
  updatedAt: string;
  blocked?: boolean;
  blockedAt?: string | null;
}

interface ProfileRecord {
  displayName?: string;
  photoDataUrl?: string | null;
  bankName?: string | null;
  bankAccount?: string;
}

interface VerificationRecord {
  id: string;
  ownerId: string;
  status: "PENDING" | "VERIFIED" | "EXPIRED";
  createdAt: string;
  verifiedAt: string | null;
}

interface PhoneIndex {
  userId: string;
  createdAt: string;
}

export interface AdminUser {
  id: string;
  phone: string;
  displayName: string;
  photoDataUrl: string | null;
  bankName: string | null;
  bankAccount: string;
  blocked: boolean;
  createdAt: string;
  updatedAt: string;
  verifiedCount: number;
  pendingCount: number;
  income: number;
  lastActivity: string | null;
}

export interface AdminDashboardData {
  users: AdminUser[];
  stats: {
    totalUsers: number;
    activeUsers: number;
    blockedUsers: number;
    verifiedJobs: number;
    totalIncome: number;
    todayIncome: number;
  };
}

export async function getDashboardData(): Promise<AdminDashboardData> {
  await ensureCurrentSalaryRun();
  const [userMap, profileMap, recordMap] = await Promise.all([
    getValue<Record<string, PhoneUserRecord>>("phoneUsers"),
    getValue<Record<string, ProfileRecord>>("profiles"),
    getValue<Record<string, VerificationRecord>>("records"),
  ]);
  const users = Object.values(userMap ?? {});
  const records = Object.values(recordMap ?? {});
  const today = new Date().toDateString();
  const ledgerMap = await getSalaryLedgerMap(users.map((user) => user.id));
  let currentVerifiedJobs = 0;
  let currentTodayIncome = 0;

  const rows = users
    .map((user): AdminUser => {
      const userRecords = records.filter((record) => record.ownerId === user.id);
      const verified = userRecords.filter(
        (record) => record.status === "VERIFIED",
      );
      const ledger = ledgerMap[user.id];
      const currentVerified = verified.filter(
        (record) =>
          record.verifiedAt &&
          (!ledger?.cutoffAt || record.verifiedAt > ledger.cutoffAt),
      );
      currentVerifiedJobs += currentVerified.length;
      currentTodayIncome +=
        currentVerified.filter(
          (record) =>
            record.verifiedAt &&
            new Date(record.verifiedAt).toDateString() === today,
        ).length * SALARY_PER_VERIFICATION;
      const profile = profileMap?.[user.id];
      return {
        id: user.id,
        phone: user.phone,
        displayName: profile?.displayName || user.username || user.phone,
        photoDataUrl: profile?.photoDataUrl || null,
        bankName: profile?.bankName || null,
        bankAccount: profile?.bankAccount || "",
        blocked: Boolean(user.blocked),
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
        verifiedCount: currentVerified.length,
        pendingCount: userRecords.filter(
          (record) => record.status === "PENDING",
        ).length,
        income:
          (ledger?.carryAmount ?? 0) +
          currentVerified.length * SALARY_PER_VERIFICATION,
        lastActivity:
          userRecords
            .map((record) => record.verifiedAt ?? record.createdAt)
            .sort()
            .at(-1) ?? null,
      };
    })
    .sort((a, b) => b.income - a.income || b.createdAt.localeCompare(a.createdAt));

  return {
    users: rows,
    stats: {
      totalUsers: rows.length,
      activeUsers: rows.filter((user) => !user.blocked).length,
      blockedUsers: rows.filter((user) => user.blocked).length,
      verifiedJobs: currentVerifiedJobs,
      totalIncome: rows.reduce((sum, user) => sum + user.income, 0),
      todayIncome: currentTodayIncome,
    },
  };
}

function normalizePhone(value: string) {
  const phone = value.replace(/[\s()+-]/g, "");
  if (!/^\d{8,16}$/.test(phone)) {
    throw new Error("Утасны дугаар 8-16 оронтой байна.");
  }
  return phone;
}

export async function updateUserPhone(userId: string, value: string) {
  const phone = normalizePhone(value);
  const user = await getValue<PhoneUserRecord>(`phoneUsers/${userId}`);
  if (!user) throw new Error("Хэрэглэгч олдсонгүй.");

  const existing = await getValue<PhoneIndex>(`phoneAccounts/${phone}`);
  if (existing && existing.userId !== userId) {
    throw new Error("Энэ дугаар өөр хэрэглэгчид бүртгэлтэй байна.");
  }
  if (phone === user.phone) return user;

  await setValue(`phoneAccounts/${phone}`, {
    userId,
    createdAt: existing?.createdAt ?? new Date().toISOString(),
  });
  await updateValue(`phoneUsers/${userId}`, {
    phone,
    username: phone,
    updatedAt: new Date().toISOString(),
  });
  const oldIndex = await getValue<PhoneIndex>(`phoneAccounts/${user.phone}`);
  if (oldIndex?.userId === userId) {
    await removeValue(`phoneAccounts/${user.phone}`);
  }
  return getValue<PhoneUserRecord>(`phoneUsers/${userId}`);
}

export async function setUserBlocked(userId: string, blocked: boolean) {
  const user = await getValue<PhoneUserRecord>(`phoneUsers/${userId}`);
  if (!user) throw new Error("Хэрэглэгч олдсонгүй.");
  await updateValue(`phoneUsers/${userId}`, {
    blocked,
    blockedAt: blocked ? new Date().toISOString() : null,
    updatedAt: new Date().toISOString(),
  });
}
