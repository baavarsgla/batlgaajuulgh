import "server-only";

import { createHash } from "node:crypto";
import { getValue, setValue, updateValue } from "./firebase";

export const SALARY_PER_VERIFICATION = 40;

export type SalaryEntryStatus = "PENDING" | "PAID" | "POSTPONED";
export type SalaryEventType =
  | "CUT_OFF"
  | "PAID"
  | "POSTPONED"
  | "BANK_MISSING";

export interface SalarySchedule {
  id: "current";
  month: number;
  day: number;
  hour: number;
  minute: number;
  scheduledAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface SalaryRun {
  id: string;
  scheduleId: string;
  cutoffAt: string;
  status: "OPEN" | "CLOSED";
  createdAt: string;
  updatedAt: string;
}

export interface SalaryEntry {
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
  updatedAt: string;
  blocked?: boolean;
}

interface UserRecord {
  id: string;
  username: string;
  createdAt: string;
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

export interface SalaryOverviewEntry extends SalaryEntry {
  currentBankName: string | null;
  currentBankAccount: string;
  currentDisplayName: string;
  bankMissing: boolean;
}

export interface SalaryOverview {
  schedule: SalarySchedule | null;
  run: SalaryRun | null;
  entries: SalaryOverviewEntry[];
  stats: {
    userCount: number;
    pendingCount: number;
    pendingAmount: number;
    paidAmount: number;
    postponedAmount: number;
    missingBankCount: number;
  };
}

export interface SalaryLedger {
  cutoffAt: string | null;
  carryAmount: number;
  pendingAmount: number;
  pendingRunId: string | null;
}

function runIdForCutoff(cutoffAt: string) {
  return createHash("sha256").update(cutoffAt).digest("hex").slice(0, 24);
}

function assertInteger(value: unknown, label: string) {
  const number = Number(value);
  if (!Number.isInteger(number)) {
    throw new Error(`${label} зөв тоо байх ёстой.`);
  }
  return number;
}

export function normalizeSalaryScheduleInput(input: {
  month?: unknown;
  day?: unknown;
  hour?: unknown;
  minute?: unknown;
}) {
  const month = assertInteger(input.month, "Сар");
  const day = assertInteger(input.day, "Өдөр");
  const hour = assertInteger(input.hour, "Цаг");
  const minute = assertInteger(input.minute, "Минут");

  if (month < 1 || month > 12) throw new Error("Сар 1-12 хооронд байна.");
  if (hour < 0 || hour > 23) throw new Error("Цаг 0-23 хооронд байна.");
  if (minute < 0 || minute > 59) {
    throw new Error("Минут 0-59 хооронд байна.");
  }

  const year = new Date().getFullYear();
  const scheduledDate = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (
    scheduledDate.getFullYear() !== year ||
    scheduledDate.getMonth() !== month - 1 ||
    scheduledDate.getDate() !== day
  ) {
    throw new Error("Сонгосон сарын өдөр буруу байна.");
  }

  return {
    month,
    day,
    hour,
    minute,
    scheduledAt: scheduledDate.toISOString(),
  };
}

function salaryConfigPath() {
  return "salaryConfig/current";
}

function salaryRunPath(runId: string) {
  return `salaryRuns/${runId}`;
}

function salaryEntriesPath(runId: string) {
  return `salaryEntries/${runId}`;
}

function salaryEntryPath(runId: string, userId: string) {
  return `salaryEntries/${runId}/${userId}`;
}

function salaryStatePath(userId: string) {
  return `salaryStates/${userId}`;
}

function salaryEventPath(userId: string, eventId: string) {
  return `salaryEvents/${userId}/${eventId}`;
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

  return [...users.values()]
    .filter((user) => !user.blocked)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

function userOwnerIds(user: SalaryUser) {
  return new Set([user.id, user.username, user.phone].filter(Boolean));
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

function buildOverviewEntry(
  entry: SalaryEntry,
  profileMap: Record<string, ProfileRecord> | null,
) {
  const profile = profileMap?.[entry.userId];
  return {
    ...entry,
    currentBankName: profile?.bankName ?? entry.bankName ?? null,
    currentBankAccount: profile?.bankAccount ?? entry.bankAccount,
    currentDisplayName: profile?.displayName || entry.displayName,
    bankMissing: !(
      (profile?.bankName ?? entry.bankName) &&
      (profile?.bankAccount ?? entry.bankAccount)
    ),
  } satisfies SalaryOverviewEntry;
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

async function getLatestRun() {
  const runs = Object.values(
    (await getValue<Record<string, SalaryRun>>("salaryRuns")) ?? {},
  );
  return runs.sort((a, b) => b.cutoffAt.localeCompare(a.cutoffAt))[0] ?? null;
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

export async function getSalaryLedgerMap(userIds: string[]) {
  const [stateMap, entryGroups] = await Promise.all([
    getValue<Record<string, SalaryState>>("salaryStates"),
    getValue<Record<string, Record<string, SalaryEntry>>>("salaryEntries"),
  ]);

  return Object.fromEntries(
    userIds.map((userId) => {
      const pendingEntry = latestPendingEntryForUser(entryGroups, userId);
      if (pendingEntry) {
        return [
          userId,
          {
            cutoffAt: pendingEntry.cutoffAt,
            carryAmount: 0,
            pendingAmount: pendingEntry.amount,
            pendingRunId: pendingEntry.runId,
          } satisfies SalaryLedger,
        ];
      }

      const state = stateMap?.[userId];
      return [
        userId,
        {
          cutoffAt: state?.lastCutoffAt ?? null,
          carryAmount: state?.carryAmount ?? 0,
          pendingAmount: 0,
          pendingRunId: null,
        } satisfies SalaryLedger,
      ];
    }),
  );
}

export async function ensureCurrentSalaryRun() {
  const schedule = await getValue<SalarySchedule>(salaryConfigPath());
  if (!schedule) return null;
  return materializeSalaryRun(schedule);
}

async function materializeSalaryRun(schedule: SalarySchedule) {
  if (schedule.scheduledAt > new Date().toISOString()) return null;

  const runId = runIdForCutoff(schedule.scheduledAt);
  const existingRun = await getValue<SalaryRun>(salaryRunPath(runId));
  if (existingRun) return existingRun;

  const now = new Date().toISOString();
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

  const run: SalaryRun = {
    id: runId,
    scheduleId: schedule.id,
    cutoffAt: schedule.scheduledAt,
    status: "OPEN",
    createdAt: now,
    updatedAt: now,
  };
  await setValue(salaryRunPath(runId), run);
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
  return run;
}

async function closeRunIfSettled(runId: string) {
  const entries = Object.values(
    (await getValue<Record<string, SalaryEntry>>(salaryEntriesPath(runId))) ??
      {},
  );
  if (!entries.length || entries.some((entry) => entry.status === "PENDING")) {
    return;
  }
  await updateValue(salaryRunPath(runId), {
    status: "CLOSED",
    updatedAt: new Date().toISOString(),
  });
}

export async function saveSalarySchedule(input: {
  month?: unknown;
  day?: unknown;
  hour?: unknown;
  minute?: unknown;
}) {
  const normalized = normalizeSalaryScheduleInput(input);
  const existing = await getValue<SalarySchedule>(salaryConfigPath());
  const now = new Date().toISOString();
  const schedule: SalarySchedule = {
    id: "current",
    ...normalized,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  await setValue(salaryConfigPath(), schedule);
  await materializeSalaryRun(schedule);
  return getSalaryOverview();
}

export async function getSalaryOverview(): Promise<SalaryOverview> {
  const schedule = await getValue<SalarySchedule>(salaryConfigPath());
  if (schedule) await ensureCurrentSalaryRun();

  const [run, profileMap] = await Promise.all([
    getLatestRun(),
    getValue<Record<string, ProfileRecord>>("profiles"),
  ]);
  const entries = run
    ? Object.values(
        (await getValue<Record<string, SalaryEntry>>(
          salaryEntriesPath(run.id),
        )) ?? {},
      )
        .map((entry) => buildOverviewEntry(entry, profileMap))
        .sort(
          (a, b) =>
            b.amount - a.amount ||
            a.currentDisplayName.localeCompare(b.currentDisplayName),
        )
    : [];

  return {
    schedule,
    run,
    entries,
    stats: {
      userCount: entries.length,
      pendingCount: entries.filter((entry) => entry.status === "PENDING").length,
      pendingAmount: entries
        .filter((entry) => entry.status === "PENDING")
        .reduce((sum, entry) => sum + entry.amount, 0),
      paidAmount: entries
        .filter((entry) => entry.status === "PAID")
        .reduce((sum, entry) => sum + entry.amount, 0),
      postponedAmount: entries
        .filter((entry) => entry.status === "POSTPONED")
        .reduce((sum, entry) => sum + entry.amount, 0),
      missingBankCount: entries.filter((entry) => entry.bankMissing).length,
    },
  };
}

export async function settleSalaryEntry(input: {
  runId: string;
  userId: string;
  action: "paid" | "postponed";
}) {
  const entry = await getValue<SalaryEntry>(
    salaryEntryPath(input.runId, input.userId),
  );
  if (!entry) throw new Error("Цалингийн мөр олдсонгүй.");
  if (entry.status !== "PENDING") return entry;

  const now = new Date().toISOString();
  const profile = await getValue<ProfileRecord>(`profiles/${input.userId}`);
  const bankName = profile?.bankName ?? entry.bankName;
  const bankAccount = profile?.bankAccount ?? entry.bankAccount;
  const missingBank = !bankName || !bankAccount;
  if (input.action === "paid" && missingBank) {
    throw new Error("Дансны мэдээлэл дутуу тул цалин буулгах боломжгүй.");
  }
  const status: SalaryEntryStatus =
    input.action === "paid" ? "PAID" : "POSTPONED";
  await updateValue(salaryEntryPath(input.runId, input.userId), {
    status,
    updatedAt: now,
    paidAt: input.action === "paid" ? now : null,
    postponedAt: input.action === "postponed" ? now : null,
    note:
      input.action === "postponed" && missingBank
        ? "Дансны мэдээлэл дутуу тул цалин хойшлогдлоо."
        : null,
  });
  await setValue(salaryStatePath(input.userId), {
    userId: input.userId,
    lastCutoffAt: entry.cutoffAt,
    carryAmount: input.action === "postponed" ? entry.amount : 0,
    updatedAt: now,
  } satisfies SalaryState);
  await writeSalaryEvent(
    salaryEvent({
      userId: input.userId,
      runId: input.runId,
      type: input.action === "paid" ? "PAID" : "POSTPONED",
      amount: entry.amount,
      title:
        input.action === "paid" ? "Цалин буусан" : "Цалин хойшлогдсон",
      message:
        input.action === "paid"
          ? `${entry.amount}₮ цалин буусан.`
          : missingBank
            ? "Дансны мэдээлэл дутуу тул цалин хойшлогдож, дүн шинэ орлогод нэмэгдлээ."
            : `${entry.amount}₮ цалин хойшлогдож, шинэ орлогод нэмэгдлээ.`,
      severity: input.action === "paid" ? "success" : "warning",
      createdAt: now,
    }),
  );
  if (input.action === "postponed" && missingBank) {
    await writeSalaryEvent(
      salaryEvent({
        userId: input.userId,
        runId: input.runId,
        type: "BANK_MISSING",
        amount: entry.amount,
        title: "Дансны мэдээлэл дутуу",
        message: "Цалин авахын тулд профайл хэсэгт банк болон дансаа бүртгэнэ үү.",
        severity: "warning",
        createdAt: now,
      }),
    );
  }
  await closeRunIfSettled(input.runId);
  return getValue<SalaryEntry>(salaryEntryPath(input.runId, input.userId));
}
