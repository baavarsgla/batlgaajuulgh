import "server-only";

import { readFile, rename } from "node:fs/promises";
import path from "node:path";
import {
  applicationDefault,
  cert,
  getApp as getAdminApp,
  getApps as getAdminApps,
  initializeApp as initializeAdminApp,
  type App as AdminApp,
} from "firebase-admin/app";
import {
  getDatabase as getAdminDatabase,
  type Database as AdminDatabase,
} from "firebase-admin/database";

const ADMIN_APP_NAME = "mungu-dashboard-admin";
const LOCAL_DATABASE_PATH = path.join(
  process.cwd(),
  ".data",
  "local-database.json",
);
const AUTH_REFRESH_MARGIN_MS = 60_000;

interface FirebaseConnection {
  mode: "admin" | "authenticated-rest";
  adminDatabase?: AdminDatabase;
}

interface FirebaseAuthResponse {
  idToken: string;
  refreshToken: string;
  expiresIn: string;
  localId: string;
}

interface FirebaseRefreshResponse {
  access_token: string;
  expires_in: string;
  refresh_token: string;
  user_id: string;
}

interface CachedAuthToken {
  idToken: string;
  refreshToken: string;
  expiresAt: number;
  userId: string;
}

interface RestResult<T> {
  data: T;
  headers: Headers;
}

class FirebaseRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
  }
}

function requiredEnv(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required.`);
  return value;
}

function hasServiceAccountConfig() {
  const hasClientEmail = Boolean(process.env.FIREBASE_CLIENT_EMAIL);
  const hasPrivateKey = Boolean(process.env.FIREBASE_PRIVATE_KEY);

  if (hasClientEmail !== hasPrivateKey) {
    throw new Error(
      "FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY must be configured together.",
    );
  }

  return hasClientEmail && hasPrivateKey;
}

function getOrCreateAdminApp(): AdminApp {
  const existingApp = getAdminApps().find(
    (candidate) => candidate.name === ADMIN_APP_NAME,
  );
  if (existingApp) return getAdminApp(ADMIN_APP_NAME);

  const credential = hasServiceAccountConfig()
    ? cert({
        projectId: requiredEnv("FIREBASE_PROJECT_ID"),
        clientEmail: requiredEnv("FIREBASE_CLIENT_EMAIL"),
        privateKey: requiredEnv("FIREBASE_PRIVATE_KEY").replace(/\\n/g, "\n"),
      })
    : applicationDefault();

  return initializeAdminApp(
    {
      credential,
      databaseURL: requiredEnv("FIREBASE_DATABASE_URL"),
    },
    ADMIN_APP_NAME,
  );
}

function createConnection(): FirebaseConnection {
  if (
    hasServiceAccountConfig() ||
    Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS)
  ) {
    return {
      mode: "admin",
      adminDatabase: getAdminDatabase(getOrCreateAdminApp()),
    };
  }

  return { mode: "authenticated-rest" };
}

const connection = createConnection();
let cachedAuthToken: CachedAuthToken | null = null;
let authTokenPromise: Promise<CachedAuthToken> | null = null;
let localMigrationPromise: Promise<void> | null = null;

export const firebaseConnectionMode = connection.mode;

function serverAuthEmail() {
  return (
    process.env.FIREBASE_SERVER_AUTH_EMAIL?.trim() ||
    `server-${requiredEnv("FIREBASE_PROJECT_ID")}@example.com`
  );
}

function serverAuthPassword() {
  const password =
    process.env.FIREBASE_SERVER_AUTH_PASSWORD ??
    process.env.APP_LOGIN_PASSWORD;
  if (!password || password.length < 6) {
    throw new Error(
      "FIREBASE_SERVER_AUTH_PASSWORD or APP_LOGIN_PASSWORD must contain at least 6 characters.",
    );
  }
  return password;
}

async function readJsonResponse(response: Response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

function firebaseErrorDetails(payload: unknown) {
  if (
    typeof payload === "object" &&
    payload !== null &&
    "error" in payload &&
    typeof payload.error === "object" &&
    payload.error !== null &&
    "message" in payload.error &&
    typeof payload.error.message === "string"
  ) {
    return payload.error.message;
  }
  if (
    typeof payload === "object" &&
    payload !== null &&
    "error" in payload &&
    typeof payload.error === "string"
  ) {
    return payload.error;
  }
  return "Firebase request failed.";
}

async function identityRequest<T>(endpoint: string, body: unknown) {
  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:${endpoint}?key=${encodeURIComponent(requiredEnv("FIREBASE_API_KEY"))}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    },
  );
  const payload = await readJsonResponse(response);
  if (!response.ok) {
    const code = firebaseErrorDetails(payload);
    throw new FirebaseRequestError(code, response.status, code);
  }
  return payload as T;
}

function cacheAuthResponse(response: FirebaseAuthResponse) {
  const token = {
    idToken: response.idToken,
    refreshToken: response.refreshToken,
    expiresAt: Date.now() + Number(response.expiresIn) * 1_000,
    userId: response.localId,
  };
  cachedAuthToken = token;
  return token;
}

async function signInOrCreateServerUser() {
  const credentials = {
    email: serverAuthEmail(),
    password: serverAuthPassword(),
    returnSecureToken: true,
  };

  try {
    return cacheAuthResponse(
      await identityRequest<FirebaseAuthResponse>(
        "signInWithPassword",
        credentials,
      ),
    );
  } catch (error) {
    if (
      !(error instanceof FirebaseRequestError) ||
      !["EMAIL_NOT_FOUND", "INVALID_LOGIN_CREDENTIALS"].includes(error.code)
    ) {
      throw error;
    }
  }

  try {
    return cacheAuthResponse(
      await identityRequest<FirebaseAuthResponse>("signUp", credentials),
    );
  } catch (error) {
    if (
      error instanceof FirebaseRequestError &&
      error.code === "EMAIL_EXISTS"
    ) {
      throw new Error(
        "Firebase server account exists, but its password does not match FIREBASE_SERVER_AUTH_PASSWORD.",
      );
    }
    throw error;
  }
}

async function refreshServerToken(refreshToken: string) {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });
  const response = await fetch(
    `https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(requiredEnv("FIREBASE_API_KEY"))}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      cache: "no-store",
    },
  );
  const payload = await readJsonResponse(response);
  if (!response.ok) {
    const code = firebaseErrorDetails(payload);
    throw new FirebaseRequestError(code, response.status, code);
  }

  const refreshed = payload as FirebaseRefreshResponse;
  const token = {
    idToken: refreshed.access_token,
    refreshToken: refreshed.refresh_token,
    expiresAt: Date.now() + Number(refreshed.expires_in) * 1_000,
    userId: refreshed.user_id,
  };
  cachedAuthToken = token;
  return token;
}

async function getServerAuthToken(forceRefresh = false) {
  if (
    !forceRefresh &&
    cachedAuthToken &&
    cachedAuthToken.expiresAt - AUTH_REFRESH_MARGIN_MS > Date.now()
  ) {
    return cachedAuthToken;
  }
  if (authTokenPromise) return authTokenPromise;

  authTokenPromise = (async () => {
    if (cachedAuthToken?.refreshToken) {
      try {
        return await refreshServerToken(cachedAuthToken.refreshToken);
      } catch {
        cachedAuthToken = null;
      }
    }
    return signInOrCreateServerUser();
  })();

  try {
    return await authTokenPromise;
  } finally {
    authTokenPromise = null;
  }
}

function encodedDatabasePath(databasePath: string) {
  return databasePath
    .split("/")
    .filter(Boolean)
    .map(encodeURIComponent)
    .join("/");
}

async function restRequest<T>(
  databasePath: string,
  init: RequestInit,
  query?: Record<string, string>,
  retryAuth = true,
): Promise<RestResult<T>> {
  const token = await getServerAuthToken(!retryAuth);
  const databaseUrl = requiredEnv("FIREBASE_DATABASE_URL").replace(/\/$/, "");
  const url = new URL(`${databaseUrl}/${encodedDatabasePath(databasePath)}.json`);
  url.searchParams.set("auth", token.idToken);
  for (const [key, value] of Object.entries(query ?? {})) {
    url.searchParams.set(key, value);
  }

  const response = await fetch(url, { ...init, cache: "no-store" });
  const payload = await readJsonResponse(response);
  if (!response.ok) {
    if (retryAuth && response.status === 401) {
      cachedAuthToken = null;
      return restRequest<T>(databasePath, init, query, false);
    }
    const code = firebaseErrorDetails(payload);
    throw new FirebaseRequestError(code, response.status, code);
  }
  return { data: payload as T, headers: response.headers };
}

async function setRestValueIfAbsentRaw(
  databasePath: string,
  value: unknown,
) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const current = await restRequest<unknown>(databasePath, {
      method: "GET",
      headers: { "X-Firebase-ETag": "true" },
    });
    if (current.data !== null) return false;

    const etag = current.headers.get("etag");
    if (!etag) throw new Error("Firebase did not return an ETag.");

    try {
      await restRequest(databasePath, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "if-match": etag,
        },
        body: JSON.stringify(value),
      });
      return true;
    } catch (error) {
      if (
        error instanceof FirebaseRequestError &&
        error.status === 412
      ) {
        continue;
      }
      throw error;
    }
  }
  return false;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function migrateLocalDatabase() {
  let localDatabase: Record<string, unknown>;
  try {
    const content = await readFile(LOCAL_DATABASE_PATH, "utf8");
    const parsed = JSON.parse(content) as unknown;
    if (!isObject(parsed)) {
      throw new Error("Local database root must be a JSON object.");
    }
    localDatabase = parsed;
  } catch (error) {
    if (
      error instanceof Error &&
      "code" in error &&
      error.code === "ENOENT"
    ) {
      return;
    }
    throw error;
  }

  for (const collectionName of ["users", "authSessions", "records"]) {
    const collection = localDatabase[collectionName];
    if (!isObject(collection)) continue;

    for (const [key, value] of Object.entries(collection)) {
      if (
        collectionName === "authSessions" &&
        isObject(value) &&
        typeof value.expiresAt === "number" &&
        value.expiresAt <= Date.now()
      ) {
        continue;
      }

      if (connection.adminDatabase) {
        await connection.adminDatabase
          .ref(`${collectionName}/${key}`)
          .transaction((currentValue) =>
            currentValue === null ? value : undefined,
          );
      } else {
        await setRestValueIfAbsentRaw(`${collectionName}/${key}`, value);
      }
    }
  }

  const backupPath = path.join(
    path.dirname(LOCAL_DATABASE_PATH),
    `local-database.migrated-${Date.now()}.json`,
  );
  await rename(LOCAL_DATABASE_PATH, backupPath);
  console.info(`[firebase] Local data migrated to Realtime Database.`);
}

async function ensureLocalDatabaseMigrated() {
  if (!localMigrationPromise) {
    localMigrationPromise = migrateLocalDatabase();
  }
  return localMigrationPromise;
}

export async function getValue<T>(databasePath: string): Promise<T | null> {
  await ensureLocalDatabaseMigrated();
  if (connection.adminDatabase) {
    const snapshot = await connection.adminDatabase
      .ref(databasePath)
      .once("value");
    return snapshot.exists() ? (snapshot.val() as T) : null;
  }

  return (await restRequest<T | null>(databasePath, { method: "GET" })).data;
}

export async function setValue(databasePath: string, value: unknown) {
  await ensureLocalDatabaseMigrated();
  if (connection.adminDatabase) {
    await connection.adminDatabase.ref(databasePath).set(value);
    return;
  }

  await restRequest(databasePath, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(value),
  });
}

export async function setValueIfAbsent(
  databasePath: string,
  value: unknown,
) {
  await ensureLocalDatabaseMigrated();
  if (connection.adminDatabase) {
    const result = await connection.adminDatabase
      .ref(databasePath)
      .transaction((currentValue) => {
        if (currentValue !== null) return;
        return value;
      });
    return result.committed;
  }

  return setRestValueIfAbsentRaw(databasePath, value);
}

export async function updateValue(
  databasePath: string,
  values: Record<string, unknown>,
) {
  await ensureLocalDatabaseMigrated();
  if (connection.adminDatabase) {
    await connection.adminDatabase.ref(databasePath).update(values);
    return;
  }

  await restRequest(databasePath, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(values),
  });
}

export async function removeValue(databasePath: string) {
  await ensureLocalDatabaseMigrated();
  if (connection.adminDatabase) {
    await connection.adminDatabase.ref(databasePath).remove();
    return;
  }

  await restRequest(databasePath, { method: "DELETE" });
}

export async function findValuesByChild<T>(
  databasePath: string,
  childName: string,
  value: string,
): Promise<T[]> {
  await ensureLocalDatabaseMigrated();
  const values: T[] = [];

  if (connection.adminDatabase) {
    const snapshot = await connection.adminDatabase
      .ref(databasePath)
      .orderByChild(childName)
      .equalTo(value)
      .once("value");
    snapshot.forEach((childSnapshot) => {
      values.push(childSnapshot.val() as T);
      return false;
    });
    return values;
  }

  try {
    const result = await restRequest<Record<string, T> | null>(
      databasePath,
      { method: "GET" },
      {
        orderBy: JSON.stringify(childName),
        equalTo: JSON.stringify(value),
      },
    );
    return result.data ? Object.values(result.data) : values;
  } catch (error) {
    if (
      !(error instanceof FirebaseRequestError) ||
      !error.code.startsWith("Index not defined")
    ) {
      throw error;
    }
  }

  const collection = (
    await restRequest<Record<string, T> | null>(databasePath, {
      method: "GET",
    })
  ).data;
  if (!collection) return values;

  return Object.values(collection).filter(
    (item) => isObject(item) && item[childName] === value,
  );
}
