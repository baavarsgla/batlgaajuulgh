import "server-only";

import { createHash } from "node:crypto";
import type { AuthUser } from "./auth";
import { getValue, setValue, updateValue } from "./firebase";

const SALARY_PER_VERIFICATION = 40;

type SalaryEntryStatus = "PENDING" | "PAID" | "POSTPONED";
type SalaryEventType = "CUT_OFF" | "PAID" | "POSTPONED" | "BANK_MISSING";

interface SalarySchedule {
  id: "current";
  scheduledAt: string;
}

interface SalaryRun {
  id: string;
  scheduleId: string;
  cutoffAt: string;
  status: "OPEN" | "CLOSED";
  createdAt: string;
  updatedAt: string;
}

interface SalaryEntry {
  id: string;
  runId: string;
  userId: string;
  phone: string | null;
  displayName: string;
  bankName: string | null;
  bankAccount: string;
  amount: number;
  carriedAmount: number;
  earnedAmount: number;
  verifiedCount: number;
  cutoffAt: string;
  status: SalaryEntryStatus;
  createdAt: string;
  updatedAt: string;
  paidAt: string | null;
  postponedAt: string | null;
  note: string | null;
}

export interface SalaryEvent {
  id: string;
  userId: string;
  runId: string;
  type: SalaryEventType;
  amount: number;
  title: string;
  message: string;
  severity: "info" | "success" | "warning";
  createdAt: string;
  readAt: string | null;
}

interface PhoneUserRecord {
  id: string;
  username: string;
  phone: string;
  createdAt: string;
  blocked?: boolean;
}

interface UserRecord {
  id: string;
  username: string;
  createdAt: string;
}

interface ProfileRecord {
  displayName?: string;
  bankName?: string | null;
  bankAccount?: string;
}

interface VerificationRecord {
  id: string;
  ownerId: string;
  status: "PENDING" | "VERIFIED" | "EXPIRED";
  verifiedAt: string | null;
}

interface SalaryState {
  userId: string;
  lastCutoffAt: string | null;
  carryAmount: number;
  updatedAt: string;
}

interface SalaryUser {
  id: string;
  username: string;
  phone: string | null;
  createdAt: string;
  blocked: boolean;
}

export interface UserSalaryStatus {
  currentIncome: number;
  carryAmount: number;
  cutoffAt: string | null;
  pendingPayout: number;
  pendingCutoffAt: string | null;
  pendingRunId: string | null;
  events: SalaryEvent[];
}

function runIdForCutoff(cutoffAt: string) {
  return createHash("sha256").update(cutoffAt).digest("hex").slice(0, 24);
}

function salaryRunPath(runId: string) {
  return `salaryRuns/${runId}`;
}

function salaryEntriesPath(runId: string) {
  return `salaryEntries/${runId}`;
}

function salaryStatePath(userId: string) {
  return `salaryStates/${userId}`;
}

function salaryEventPath(userId: string, eventId: string) {
  return `salaryEvents/${userId}/${eventId}`;
}

function stringIds(values: Array<string | null | undefined>) {
  return values.filter((value): value is string => Boolean(value));
}

function userOwnerIds(user: Pick<AuthUser, "id" | "username" | "phone">) {
  return new Set(stringIds([user.id, user.username, user.phone]));
}

function isAfter(value: string, lowerBound: string | null) {
  return !lowerBound || value > lowerBound;
}

function isAtOrBefore(value: string, upperBound: string) {
  return value <= upperBound;
}

function collectUsers(
  phoneUserMap: Record<string, PhoneUserRecord> | null,
  userMap: Record<string, UserRecord> | null,
) {
  const users = new Map<string, SalaryUser>();
  for (const user of Object.values(phoneUserMap ?? {})) {
    users.set(user.id, {
      id: user.id,
      username: user.username,
      phone: user.phone,
      createdAt: user.createdAt,
      blocked: Boolean(user.blocked),
    });
  }

  for (const user of Object.values(userMap ?? {})) {
    if (users.has(user.id)) continue;
    users.set(user.id, {
      id: user.id,
      username: user.username,
      phone: null,
      createdAt: user.createdAt,
      blocked: false,
    });
  }

  return [...users.values()].filter((user) => !user.blocked);
}

async function writeSalaryEvent(event: SalaryEvent) {
  await setValue(salaryEventPath(event.userId, event.id), event);
}

function salaryEvent(input: {
  userId: string;
  runId: string;
  type: SalaryEventType;
  amount: number;
  title: string;
  message: string;
  severity: SalaryEvent["severity"];
  createdAt: string;
}) {
  return {
    id: `${input.runId}-${input.type.toLowerCase()}`,
    userId: input.userId,
    runId: input.runId,
    type: input.type,
    amount: input.amount,
    title: input.title,
    message: input.message,
    severity: input.severity,
    createdAt: input.createdAt,
    readAt: null,
  } satisfies SalaryEvent;
}

function verifiedRecordsForUser(
  records: VerificationRecord[],
  user: SalaryUser,
  after: string | null,
  until: string,
) {
  const ownerIds = userOwnerIds(user);
  return records.filter(
    (record) =>
      record.status === "VERIFIED" &&
      Boolean(record.verifiedAt) &&
      ownerIds.has(record.ownerId) &&
      isAfter(record.verifiedAt as string, after) &&
      isAtOrBefore(record.verifiedAt as string, until),
  );
}

function verifiedIncomeForAuthUser(
  records: VerificationRecord[],
  user: AuthUser,
  after: string | null,
  until: string,
) {
  const ownerIds = userOwnerIds(user);
  return (
    records.filter(
      (record) =>
        record.status === "VERIFIED" &&
        Boolean(record.verifiedAt) &&
        ownerIds.has(record.ownerId) &&
        isAfter(record.verifiedAt as string, after) &&
        isAtOrBefore(record.verifiedAt as string, until),
    ).length * SALARY_PER_VERIFICATION
  );
}

async function materializeSalaryRun(schedule: SalarySchedule) {
  const now = new Date().toISOString();
  if (schedule.scheduledAt > now) return;

  const runId = runIdForCutoff(schedule.scheduledAt);
  if (await getValue<SalaryRun>(salaryRunPath(runId))) return;

  const [
    phoneUserMap,
    userMap,
    profileMap,
    recordMap,
    stateMap,
  ] = await Promise.all([
    getValue<Record<string, PhoneUserRecord>>("phoneUsers"),
    getValue<Record<string, UserRecord>>("users"),
    getValue<Record<string, ProfileRecord>>("profiles"),
    getValue<Record<string, VerificationRecord>>("records"),
    getValue<Record<string, SalaryState>>("salaryStates"),
  ]);

  const users = collectUsers(phoneUserMap, userMap);
  const records = Object.values(recordMap ?? {});
  const entries = Object.fromEntries(
    users.map((user) => {
      const profile = profileMap?.[user.id];
      const state = stateMap?.[user.id];
      const verified = verifiedRecordsForUser(
        records,
        user,
        state?.lastCutoffAt ?? null,
        schedule.scheduledAt,
      );
      const carriedAmount = state?.carryAmount ?? 0;
      const earnedAmount = verified.length * SALARY_PER_VERIFICATION;
      const entry: SalaryEntry = {
        id: user.id,
        runId,
        userId: user.id,
        phone: user.phone,
        displayName: profile?.displayName || user.username || user.phone || user.id,
        bankName: profile?.bankName ?? null,
        bankAccount: profile?.bankAccount ?? "",
        amount: carriedAmount + earnedAmount,
        carriedAmount,
        earnedAmount,
        verifiedCount: verified.length,
        cutoffAt: schedule.scheduledAt,
        status: "PENDING",
        createdAt: now,
        updatedAt: now,
        paidAt: null,
        postponedAt: null,
        note: null,
      };
      return [user.id, entry];
    }),
  );

  await setValue(salaryRunPath(runId), {
    id: runId,
    scheduleId: schedule.id,
    cutoffAt: schedule.scheduledAt,
    status: "OPEN",
    createdAt: now,
    updatedAt: now,
  } satisfies SalaryRun);
  await setValue(salaryEntriesPath(runId), entries);
  await Promise.all(
    Object.values(entries).map((entry) =>
      writeSalaryEvent(
        salaryEvent({
          userId: entry.userId,
          runId,
          type: "CUT_OFF",
          amount: entry.amount,
          title: "Цалин таслагдсан",
          message: `${entry.amount}₮ цалин хүлээгдэж байна.`,
          severity: "info",
          createdAt: now,
        }),
      ),
    ),
  );
}

function latestPendingEntryForUser(
  entryGroups: Record<string, Record<string, SalaryEntry>> | null,
  userId: string,
) {
  return Object.values(entryGroups ?? {})
    .flatMap((group) => Object.values(group))
    .filter((entry) => entry.userId === userId && entry.status === "PENDING")
    .sort((a, b) => b.cutoffAt.localeCompare(a.cutoffAt))[0] ?? null;
}

export async function getUserSalaryStatus(
  user: AuthUser,
): Promise<UserSalaryStatus> {
  const schedule = await getValue<SalarySchedule>("salaryConfig/current");
  if (schedule) await materializeSalaryRun(schedule);

  const [recordMap, state, entryGroups, eventMap] = await Promise.all([
    getValue<Record<string, VerificationRecord>>("records"),
    getValue<SalaryState>(salaryStatePath(user.id)),
    getValue<Record<string, Record<string, SalaryEntry>>>("salaryEntries"),
    getValue<Record<string, SalaryEvent>>(`salaryEvents/${user.id}`),
  ]);
  const records = Object.values(recordMap ?? {});
  const events = Object.values(eventMap ?? {}).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
  const pendingEntry = latestPendingEntryForUser(entryGroups, user.id);
  const now = new Date().toISOString();

  if (pendingEntry) {
    return {
      currentIncome: verifiedIncomeForAuthUser(
        records,
        user,
        pendingEntry.cutoffAt,
        now,
      ),
      carryAmount: 0,
      cutoffAt: pendingEntry.cutoffAt,
      pendingPayout: pendingEntry.amount,
      pendingCutoffAt: pendingEntry.cutoffAt,
      pendingRunId: pendingEntry.runId,
      events,
    };
  }

  return {
    currentIncome:
      (state?.carryAmount ?? 0) +
      verifiedIncomeForAuthUser(
        records,
        user,
        state?.lastCutoffAt ?? null,
        now,
      ),
    carryAmount: state?.carryAmount ?? 0,
    cutoffAt: state?.lastCutoffAt ?? null,
    pendingPayout: 0,
    pendingCutoffAt: null,
    pendingRunId: null,
    events,
  };
}

export async function markSalaryEventsRead(user: AuthUser) {
  const eventMap =
    (await getValue<Record<string, SalaryEvent>>(`salaryEvents/${user.id}`)) ??
    {};
  const now = new Date().toISOString();
  await Promise.all(
    Object.values(eventMap)
      .filter((event) => !event.readAt)
      .map((event) =>
        updateValue(salaryEventPath(user.id, event.id), {
          readAt: now,
        }),
      ),
  );
}
