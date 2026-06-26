"use client";

import { useEffect, useState } from "react";
import type { AuthUser } from "@/lib/auth";
import { DashboardShell } from "./dashboard-shell";
import { LoginScreen } from "./login-screen";

export function PortalApp() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    async function restoreSession() {
      try {
        const response = await fetch("/api/auth/session", {
          cache: "no-store",
        });
        const data = (await response.json()) as {
          authenticated: boolean;
          user?: AuthUser | null;
        };
        if (data.authenticated && data.user) {
          setUser(data.user);
        }
      } finally {
        setReady(true);
      }
    }

    void restoreSession();
  }, []);

  if (!ready) {
    return (
      <main className="loading-stage">
        <span className="loading-mark">V</span>
        <span>VERIFY.MN</span>
      </main>
    );
  }

  if (!user) {
    return <LoginScreen onLogin={setUser} />;
  }

  return (
    <DashboardShell
      user={user}
      onUserChanged={setUser}
      onLogout={() => setUser(null)}
    />
  );
}
