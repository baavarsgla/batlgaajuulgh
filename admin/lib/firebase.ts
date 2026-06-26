import "server-only";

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

interface CachedToken {
  idToken: string;
  refreshToken: string;
  expiresAt: number;
}

let cachedToken: CachedToken | null = null;
let tokenPromise: Promise<CachedToken> | null = null;

function requiredEnv(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required.`);
  return value;
}

async function readJson(response: Response) {
  const text = await response.text();
  return text ? (JSON.parse(text) as unknown) : null;
}

function firebaseMessage(payload: unknown) {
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
  const payload = await readJson(response);
  if (!response.ok) throw new Error(firebaseMessage(payload));
  return payload as T;
}

function serverCredentials() {
  const password =
    process.env.FIREBASE_SERVER_AUTH_PASSWORD ??
    process.env.APP_LOGIN_PASSWORD;
  if (!password) {
    throw new Error("FIREBASE_SERVER_AUTH_PASSWORD is required.");
  }
  return {
    email:
      process.env.FIREBASE_SERVER_AUTH_EMAIL?.trim() ||
      `server-${requiredEnv("FIREBASE_PROJECT_ID")}@example.com`,
    password,
    returnSecureToken: true,
  };
}

async function signIn() {
  const response = await identityRequest<FirebaseAuthResponse>(
    "signInWithPassword",
    serverCredentials(),
  );
  cachedToken = {
    idToken: response.idToken,
    refreshToken: response.refreshToken,
    expiresAt: Date.now() + Number(response.expiresIn) * 1_000,
  };
  return cachedToken;
}

async function refresh(refreshToken: string) {
  const response = await fetch(
    `https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(requiredEnv("FIREBASE_API_KEY"))}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: refreshToken,
      }),
      cache: "no-store",
    },
  );
  const payload = await readJson(response);
  if (!response.ok) throw new Error(firebaseMessage(payload));
  const token = payload as FirebaseRefreshResponse;
  cachedToken = {
    idToken: token.access_token,
    refreshToken: token.refresh_token,
    expiresAt: Date.now() + Number(token.expires_in) * 1_000,
  };
  return cachedToken;
}

async function getToken() {
  if (cachedToken && cachedToken.expiresAt - 60_000 > Date.now()) {
    return cachedToken;
  }
  if (tokenPromise) return tokenPromise;
  tokenPromise = (async () => {
    if (cachedToken?.refreshToken) {
      try {
        return await refresh(cachedToken.refreshToken);
      } catch {
        cachedToken = null;
      }
    }
    return signIn();
  })();
  try {
    return await tokenPromise;
  } finally {
    tokenPromise = null;
  }
}

function databaseUrl(path: string, token: string) {
  const root = requiredEnv("FIREBASE_DATABASE_URL").replace(/\/$/, "");
  const encoded = path
    .split("/")
    .filter(Boolean)
    .map(encodeURIComponent)
    .join("/");
  const url = new URL(`${root}/${encoded}.json`);
  url.searchParams.set("auth", token);
  return url;
}

async function request<T>(path: string, init: RequestInit, retry = true) {
  const token = await getToken();
  const response = await fetch(databaseUrl(path, token.idToken), {
    ...init,
    cache: "no-store",
  });
  const payload = await readJson(response);
  if (!response.ok) {
    if (retry && response.status === 401) {
      cachedToken = null;
      return request<T>(path, init, false);
    }
    throw new Error(firebaseMessage(payload));
  }
  return payload as T;
}

export function getValue<T>(path: string) {
  return request<T | null>(path, { method: "GET" });
}

export async function setValue(path: string, value: unknown) {
  await request(path, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(value),
  });
}

export async function setValueIfAbsent(path: string, value: unknown) {
  const existing = await getValue<unknown>(path);
  if (existing !== null) return false;
  await setValue(path, value);
  return true;
}

export async function updateValue(
  path: string,
  value: Record<string, unknown>,
) {
  await request(path, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(value),
  });
}

export async function removeValue(path: string) {
  await request(path, { method: "DELETE" });
}
