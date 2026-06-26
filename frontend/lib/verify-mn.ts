import { randomInt } from "node:crypto";

const VERIFY_MN_API_URL = "https://api.verify.mn";
const DEFAULT_POLL_INTERVAL_MS = 3_000;
const DEFAULT_HARD_TIMEOUT_MS = 310_000;

declare global {
  var __verifyMnUsedSmsCodes: Set<string> | undefined;
}

const usedSmsCodes =
  globalThis.__verifyMnUsedSmsCodes ??
  (globalThis.__verifyMnUsedSmsCodes = new Set<string>());

export type VerifySessionStatus = "PENDING" | "VERIFIED" | "EXPIRED";
export type CallbackStatus = "PENDING" | "SENT" | "FAILED";

export interface CreatedVerifySession {
  sessionId: string;
  phone: string;
  shortcode: "144773";
  text: string;
  smsUri: string;
  displayInstruction: string;
  expiresAt: string;
}

export interface VerifySessionState {
  sessionId: string;
  phone: string;
  sessionStatus: VerifySessionStatus;
  callbackStatus: CallbackStatus;
  verifiedAt: string | null;
  expiresAt: string;
}

type Fetcher = typeof fetch;

interface VerifyMnClientOptions {
  apiKey?: string;
  fetcher?: Fetcher;
}

interface CreateSessionOptions {
  callback?: string;
  responseSms?: string;
}

interface PollOptions {
  intervalMs?: number;
  hardTimeoutMs?: number;
  now?: () => number;
  sleep?: (milliseconds: number) => Promise<void>;
}

export class VerifyMnError extends Error {
  public readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "VerifyMnError";
    this.status = status;
  }
}

function requireApiKey(apiKey?: string) {
  const key = apiKey ?? process.env.VERIFY_MN_API_KEY;

  if (!key) {
    throw new Error(
      "VERIFY_MN_API_KEY is missing. Add it to your server environment before starting verification.",
    );
  }

  return key;
}

function sleep(milliseconds: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, milliseconds));
}

export function normalizePhone(phone: string) {
  const normalized = phone.replace(/[\s()+-]/g, "");

  if (!/^\d{8,16}$/.test(normalized)) {
    throw new VerifyMnError(
      "Утасны дугаар 8-16 оронтой тоо байх ёстой.",
      400,
    );
  }

  return normalized;
}

export function generateSmsCode() {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const length = randomInt(4, 7);
    const minimum = 10 ** (length - 1);
    const code = String(randomInt(minimum, 10 ** length));

    if (!usedSmsCodes.has(code)) {
      usedSmsCodes.add(code);
      return code;
    }
  }

  throw new Error("Давтагдаагүй SMS код үүсгэж чадсангүй.");
}

export class VerifyMnClient {
  private readonly apiKey: string;
  private readonly fetcher: Fetcher;

  constructor(options: VerifyMnClientOptions = {}) {
    this.apiKey = requireApiKey(options.apiKey);
    this.fetcher = options.fetcher ?? fetch;
  }

  async createSession(
    phone: string,
    options: CreateSessionOptions = {},
  ): Promise<CreatedVerifySession> {
    const normalizedPhone = normalizePhone(phone);
    const text = generateSmsCode();
    const body: Record<string, string> = {
      phone: normalizedPhone,
      text,
    };

    if (options.callback) {
      body.callback = options.callback;
    }

    if (options.responseSms) {
      body.responseSms = options.responseSms;
    }

    const response = await this.fetcher(`${VERIFY_MN_API_URL}/sessions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      const message =
        response.status === 401
          ? "verify.mn API түлхүүр буруу эсвэл хүчингүй байна."
          : `verify.mn session үүсгэж чадсангүй (${response.status}).`;
      throw new VerifyMnError(message, response.status);
    }

    return (await response.json()) as CreatedVerifySession;
  }

  async getSession(sessionId: string): Promise<VerifySessionState> {
    const response = await this.fetcher(
      `${VERIFY_MN_API_URL}/sessions/${encodeURIComponent(sessionId)}`,
      {
        method: "GET",
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      },
    );

    if (!response.ok) {
      throw new VerifyMnError(
        `verify.mn төлөв шалгаж чадсангүй (${response.status}).`,
        response.status,
      );
    }

    return (await response.json()) as VerifySessionState;
  }

  async waitForVerification(
    sessionId: string,
    expiresAt: string,
    options: PollOptions = {},
  ): Promise<boolean> {
    const intervalMs = options.intervalMs ?? DEFAULT_POLL_INTERVAL_MS;
    const hardTimeoutMs =
      options.hardTimeoutMs ?? DEFAULT_HARD_TIMEOUT_MS;
    const now = options.now ?? Date.now;
    const wait = options.sleep ?? sleep;
    const startedAt = now();
    const expiresAtMs = Date.parse(expiresAt);

    if (!Number.isFinite(expiresAtMs)) {
      throw new VerifyMnError("verify.mn буруу expiresAt утга буцаалаа.", 502);
    }

    while (now() < expiresAtMs && now() - startedAt < hardTimeoutMs) {
      const state = await this.getSession(sessionId);

      if (state.sessionStatus === "VERIFIED") {
        return true;
      }

      if (state.sessionStatus === "EXPIRED") {
        return false;
      }

      const remainingMs = Math.min(
        expiresAtMs - now(),
        hardTimeoutMs - (now() - startedAt),
      );

      if (remainingMs <= 0) {
        break;
      }

      await wait(Math.min(intervalMs, remainingMs));
    }

    return false;
  }

  async verifyPhone(phone: string): Promise<boolean> {
    const session = await this.createSession(phone);
    return this.waitForVerification(session.sessionId, session.expiresAt);
  }
}

export async function verifyPhone(phone: string): Promise<boolean> {
  return new VerifyMnClient().verifyPhone(phone);
}
