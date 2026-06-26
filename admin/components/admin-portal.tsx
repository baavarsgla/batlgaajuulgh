"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";

type View = "dashboard" | "monitoring" | "permissions" | "salary";
type AuthMode = "login" | "register";
type SalaryEntryStatus = "PENDING" | "PAID" | "POSTPONED";
type SalaryStatusFilter =
  | "all"
  | "pending"
  | "paid"
  | "postponed"
  | "missingBank";
type SalarySort = "amountDesc" | "amountAsc" | "nameAsc" | "status";

interface AdminUser {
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

interface DashboardData {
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

interface SalarySchedule {
  month: number;
  day: number;
  hour: number;
  minute: number;
  scheduledAt: string;
}

interface SalaryRun {
  id: string;
  cutoffAt: string;
  status: "OPEN" | "CLOSED";
}

interface SalaryEntry {
  runId: string;
  userId: string;
  phone: string | null;
  currentDisplayName: string;
  currentBankName: string | null;
  currentBankAccount: string;
  bankMissing: boolean;
  amount: number;
  carriedAmount: number;
  earnedAmount: number;
  verifiedCount: number;
  cutoffAt: string;
  status: SalaryEntryStatus;
  note: string | null;
}

interface SalaryData {
  schedule: SalarySchedule | null;
  run: SalaryRun | null;
  entries: SalaryEntry[];
  stats: {
    userCount: number;
    pendingCount: number;
    pendingAmount: number;
    paidAmount: number;
    postponedAmount: number;
    missingBankCount: number;
  };
}

const money = new Intl.NumberFormat("mn-MN");
const SALARY_PAGE_SIZE = 8;

function defaultSalaryForm() {
  const now = new Date();
  return {
    month: String(now.getMonth() + 1),
    day: String(now.getDate()),
    hour: String(now.getHours()),
    minute: String(now.getMinutes()),
  };
}

function formatDate(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("mn-MN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function salaryStatusLabel(status: SalaryEntryStatus) {
  if (status === "PAID") return "Цалин буусан";
  if (status === "POSTPONED") return "Хойшлуулсан";
  return "Хүлээгдэж байна";
}

export function AdminPortal() {
  const [ready, setReady] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);
  const [view, setView] = useState<View>("dashboard");
  const [data, setData] = useState<DashboardData | null>(null);
  const [salary, setSalary] = useState<SalaryData | null>(null);
  const [salaryForm, setSalaryForm] = useState(defaultSalaryForm);
  const [loading, setLoading] = useState(false);
  const [salaryLoading, setSalaryLoading] = useState(false);
  const [salarySaving, setSalarySaving] = useState(false);
  const [query, setQuery] = useState("");
  const [salaryStatusFilter, setSalaryStatusFilter] =
    useState<SalaryStatusFilter>("all");
  const [salaryBankFilter, setSalaryBankFilter] = useState("all");
  const [salarySort, setSalarySort] = useState<SalarySort>("amountDesc");
  const [salaryPage, setSalaryPage] = useState(1);
  const [editingUser, setEditingUser] = useState<AdminUser | null>(null);
  const [editingPhone, setEditingPhone] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionLoading, setActionLoading] = useState("");

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/dashboard", { cache: "no-store" });
      if (response.status === 401) {
        setAuthenticated(false);
        return;
      }
      const result = (await response.json()) as DashboardData & {
        error?: string;
      };
      if (!response.ok) throw new Error(result.error);
      setData(result);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Мэдээлэл ачаалсангүй.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const loadSalary = useCallback(async () => {
    setSalaryLoading(true);
    try {
      const response = await fetch("/api/salary", { cache: "no-store" });
      if (response.status === 401) {
        setAuthenticated(false);
        return;
      }
      const result = (await response.json()) as SalaryData & {
        error?: string;
      };
      if (!response.ok) throw new Error(result.error);
      setSalary(result);
      if (result.schedule) {
        setSalaryForm({
          month: String(result.schedule.month),
          day: String(result.schedule.day),
          hour: String(result.schedule.hour),
          minute: String(result.schedule.minute),
        });
      }
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Цалин ачаалсангүй.",
      );
    } finally {
      setSalaryLoading(false);
    }
  }, []);

  useEffect(() => {
    async function restore() {
      try {
        const response = await fetch("/api/auth/session", {
          cache: "no-store",
        });
        const result = (await response.json()) as {
          authenticated: boolean;
        };
        setAuthenticated(result.authenticated);
        if (result.authenticated) await loadDashboard();
      } finally {
        setReady(true);
      }
    }
    void restore();
  }, [loadDashboard]);

  const filteredUsers = useMemo(() => {
    const term = query.trim().toLocaleLowerCase("mn-MN");
    if (!term) return data?.users ?? [];
    return (data?.users ?? []).filter((user) =>
      [user.displayName, user.phone, user.bankName, user.bankAccount]
        .filter(Boolean)
        .some((value) =>
          String(value).toLocaleLowerCase("mn-MN").includes(term),
        ),
    );
  }, [data, query]);

  const salaryBankOptions = useMemo(
    () =>
      [
        ...new Set(
          (salary?.entries ?? [])
            .map((entry) => entry.currentBankName)
            .filter((bank): bank is string => Boolean(bank)),
        ),
      ].sort((a, b) => a.localeCompare(b)),
    [salary],
  );

  const filteredSalaryEntries = useMemo(() => {
    const term = query.trim().toLocaleLowerCase("mn-MN");
    const entries = salary?.entries ?? [];
    return entries
      .filter((entry) => {
        if (!term) return true;
        return [
          entry.currentDisplayName,
          entry.phone,
          entry.currentBankName,
          entry.currentBankAccount,
        ]
          .filter(Boolean)
          .some((value) =>
            String(value).toLocaleLowerCase("mn-MN").includes(term),
          );
      })
      .filter((entry) => {
        if (salaryStatusFilter === "all") return true;
        if (salaryStatusFilter === "missingBank") return entry.bankMissing;
        return entry.status.toLowerCase() === salaryStatusFilter;
      })
      .filter((entry) => {
        if (salaryBankFilter === "all") return true;
        if (salaryBankFilter === "missing") return entry.bankMissing;
        return entry.currentBankName === salaryBankFilter;
      })
      .sort((a, b) => {
        if (salarySort === "amountAsc") return a.amount - b.amount;
        if (salarySort === "nameAsc") {
          return a.currentDisplayName.localeCompare(b.currentDisplayName);
        }
        if (salarySort === "status") {
          return (
            a.status.localeCompare(b.status) ||
            b.amount - a.amount
          );
        }
        return b.amount - a.amount;
      });
  }, [query, salary, salaryBankFilter, salarySort, salaryStatusFilter]);

  const salaryTotalPages = Math.max(
    1,
    Math.ceil(filteredSalaryEntries.length / SALARY_PAGE_SIZE),
  );
  const salaryCurrentPage = Math.min(salaryPage, salaryTotalPages);
  const pagedSalaryEntries = filteredSalaryEntries.slice(
    (salaryCurrentPage - 1) * SALARY_PAGE_SIZE,
    salaryCurrentPage * SALARY_PAGE_SIZE,
  );

  function selectView(nextView: View) {
    setView(nextView);
    if (nextView === "salary") {
      void loadSalary();
    }
  }

  function switchAuthMode(mode: AuthMode) {
    setAuthMode(mode);
    setLoginError("");
    setPassword("");
    setConfirmPassword("");
  }

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoginLoading(true);
    setLoginError("");
    const registering = authMode === "register";
    try {
      const response = await fetch(
        registering ? "/api/auth/register" : "/api/auth/login",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            username,
            password,
            confirmPassword: registering ? confirmPassword : undefined,
          }),
        },
      );
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error);
      setAuthenticated(true);
      setPassword("");
      setConfirmPassword("");
      await loadDashboard();
    } catch (error) {
      setLoginError(
        error instanceof Error
          ? error.message
          : registering
            ? "Бүртгэл үүсгэж чадсангүй."
            : "Нэвтэрч чадсангүй.",
      );
    } finally {
      setLoginLoading(false);
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "DELETE" });
    setAuthenticated(false);
    setData(null);
    setSalary(null);
  }

  async function saveSalarySchedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSalarySaving(true);
    setActionError("");
    try {
      const response = await fetch("/api/salary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          month: salaryForm.month,
          day: salaryForm.day,
          hour: salaryForm.hour,
          minute: salaryForm.minute,
        }),
      });
      const result = (await response.json()) as SalaryData & {
        error?: string;
      };
      if (!response.ok) throw new Error(result.error);
      setSalary(result);
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Цалин товлож чадсангүй.",
      );
    } finally {
      setSalarySaving(false);
    }
  }

  async function updateSalaryEntry(
    runId: string,
    userId: string,
    action: "paid" | "postponed",
  ) {
    setActionLoading(`${runId}-${userId}-${action}`);
    setActionError("");
    try {
      const response = await fetch("/api/salary/entry", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ runId, userId, action }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error);
      await loadSalary();
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : "Цалингийн төлөв шинэчилж чадсангүй.",
      );
    } finally {
      setActionLoading("");
    }
  }

  async function updateUser(userId: string, body: object, action: string) {
    setActionLoading(`${userId}-${action}`);
    setActionError("");
    try {
      const response = await fetch(`/api/users/${encodeURIComponent(userId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error);
      setEditingUser(null);
      await loadDashboard();
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : "Хэрэглэгчийг шинэчилж чадсангүй.",
      );
    } finally {
      setActionLoading("");
    }
  }

  if (!ready) {
    return <main className="admin-loading">VERIFY ADMIN</main>;
  }

  if (!authenticated) {
    return (
      <main className="admin-login-page">
        <div className="admin-ambient ambient-a" />
        <div className="admin-ambient ambient-b" />
        <section className="admin-login-card">
          <div className="admin-brand">
            <span>V</span>
            <div>
              <strong>VERIFY</strong>
              <small>ADMIN CONTROL</small>
            </div>
          </div>
          <div className="admin-login-copy">
            <p>УДИРДЛАГЫН СИСТЕМ</p>
            <h1>
              {authMode === "register" ? "Админ бүртгүүлэх" : "Админ нэвтрэх"}
            </h1>
            <span>
              {authMode === "register"
                ? "Шинэ админ эрх үүсгээд удирдлагын самбарт шууд нэвтэрнэ."
                : "Хэрэглэгч, орлого болон эрхийг нэг дор удирдана."}
            </span>
          </div>
          <div className="admin-auth-switch" role="tablist" aria-label="Админ эрх">
            <button
              type="button"
              className={authMode === "login" ? "active" : ""}
              onClick={() => switchAuthMode("login")}
            >
              Нэвтрэх
            </button>
            <button
              type="button"
              className={authMode === "register" ? "active" : ""}
              onClick={() => switchAuthMode("register")}
            >
              Бүртгүүлэх
            </button>
          </div>
          <form onSubmit={submitAuth}>
            <label>
              <span>Нэвтрэх нэр</span>
              <input
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                autoComplete="username"
                required
              />
            </label>
            <label>
              <span>Нууц үг</span>
              <input
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                type="password"
                autoComplete={authMode === "register" ? "new-password" : "current-password"}
                required
              />
            </label>
            {authMode === "register" ? (
              <label>
                <span>Нууц үг давтах</span>
                <input
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  type="password"
                  autoComplete="new-password"
                  required
                />
              </label>
            ) : null}
            {loginError ? <p className="admin-error">{loginError}</p> : null}
            <button disabled={loginLoading}>
              {loginLoading
                ? authMode === "register"
                  ? "Бүртгэж байна..."
                  : "Нэвтэрч байна..."
                : authMode === "register"
                  ? "Бүртгүүлэх"
                  : "Нэвтрэх"}
            </button>
          </form>
        </section>
      </main>
    );
  }

  const stats = data?.stats;
  const salaryScheduleDue = Boolean(
    salary?.schedule && salary.schedule.scheduledAt <= new Date().toISOString(),
  );
  return (
    <main className="admin-shell">
      <aside className="admin-sidebar">
        <div className="admin-brand">
          <span>V</span>
          <div>
            <strong>VERIFY</strong>
            <small>ADMIN</small>
          </div>
        </div>
        <span className="admin-sidebar-eyebrow">МОДУЛЬ</span>
        <nav>
          {[
            ["dashboard", "Хяналтын самбар", "⌂"],
            ["monitoring", "Хяналт", "◉"],
            ["salary", "Цалин", "₮"],
            ["permissions", "Хэрэглэгчийн эрх", "◎"],
          ].map(([id, label, icon]) => (
            <button
              key={id}
              className={view === id ? "active" : ""}
              onClick={() => selectView(id as View)}
            >
              <i>{icon}</i>
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="admin-sidebar-status">
          <span />
          <div>
            <small>ERP SYNC</small>
            <strong>LIVE</strong>
          </div>
        </div>
        <button className="admin-logout" onClick={logout}>
          <i>↗</i>
          Гарах
        </button>
      </aside>

      <section className="admin-content">
        <header className="admin-header">
          <div>
            <p>VERIFY.MN / ERP CONTROL</p>
            <h1>
              {view === "dashboard"
                ? "Хяналтын самбар"
                : view === "monitoring"
                  ? "Хяналт"
                  : view === "salary"
                    ? "Цалин"
                    : "Хэрэглэгчийн эрх"}
            </h1>
          </div>
          <button
            onClick={() =>
              view === "salary" ? void loadSalary() : void loadDashboard()
            }
          >
            {(view === "salary" ? salaryLoading : loading)
              ? "Шинэчилж байна..."
              : "Шинэчлэх"}
          </button>
        </header>

        {actionError ? <p className="admin-alert">{actionError}</p> : null}

        {view === "dashboard" ? (
          <>
            <div className="admin-metrics">
              <article>
                <small>НИЙТ ХЭРЭГЛЭГЧ</small>
                <strong>{stats?.totalUsers ?? 0}</strong>
                <span>{stats?.activeUsers ?? 0} идэвхтэй</span>
              </article>
              <article>
                <small>НИЙТ ОРЛОГО</small>
                <strong>{money.format(stats?.totalIncome ?? 0)}₮</strong>
                <span>Өнөөдөр {money.format(stats?.todayIncome ?? 0)}₮</span>
              </article>
              <article>
                <small>АМЖИЛТТАЙ АЖИЛ</small>
                <strong>{stats?.verifiedJobs ?? 0}</strong>
                <span>Нэг ажил 40₮</span>
              </article>
              <article>
                <small>BLOCK ХЭРЭГЛЭГЧ</small>
                <strong>{stats?.blockedUsers ?? 0}</strong>
                <span>Нэвтрэх эрхгүй</span>
              </article>
            </div>
            <section className="admin-panel">
              <div className="admin-panel-heading">
                <div>
                  <p>ОРЛОГЫН ЭРЭМБЭ</p>
                  <h2>Шилдэг хэрэглэгчид</h2>
                </div>
              </div>
              <div className="admin-ranking">
                {(data?.users ?? []).slice(0, 6).map((user, index) => (
                  <div key={user.id}>
                    <b>{String(index + 1).padStart(2, "0")}</b>
                    <span className="admin-avatar">
                      {user.photoDataUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={user.photoDataUrl} alt="" />
                      ) : (
                        user.displayName.slice(0, 1).toUpperCase()
                      )}
                    </span>
                    <span>
                      <strong>{user.displayName}</strong>
                      <small>+976 {user.phone}</small>
                    </span>
                    <em>{money.format(user.income)}₮</em>
                  </div>
                ))}
              </div>
            </section>
          </>
        ) : null}

        {view === "monitoring" ? (
          <section className="admin-panel">
            <div className="admin-panel-heading">
              <div>
                <p>ХЭРЭГЛЭГЧИЙН ГҮЙЦЭТГЭЛ</p>
                <h2>Орлого ба ажил</h2>
              </div>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Нэр, утас, банк хайх"
              />
            </div>
            <div className="admin-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Хэрэглэгч</th>
                    <th>Баталгаажсан</th>
                    <th>Хүлээгдэж буй</th>
                    <th>Орлого</th>
                    <th>Сүүлийн идэвх</th>
                    <th>Төлөв</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((user) => (
                    <tr key={user.id}>
                      <td>
                        <strong>{user.displayName}</strong>
                        <small>+976 {user.phone}</small>
                      </td>
                      <td>{user.verifiedCount}</td>
                      <td>{user.pendingCount}</td>
                      <td className="income">{money.format(user.income)}₮</td>
                      <td>{formatDate(user.lastActivity)}</td>
                      <td>
                        <span className={user.blocked ? "blocked" : "active"}>
                          {user.blocked ? "BLOCK" : "ИДЭВХТЭЙ"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        {view === "salary" ? (
          <>
            <section className="admin-panel salary-schedule-panel">
              <div className="admin-panel-heading">
                <div>
                  <p>ЦАЛИН БУУЛГАХ</p>
                  <h2>Таслах цаг товлох</h2>
                </div>
              </div>
              <form className="salary-schedule-form" onSubmit={saveSalarySchedule}>
                <label>
                  <span>Сар</span>
                  <input
                    type="number"
                    value={salaryForm.month}
                    min={1}
                    max={12}
                    inputMode="numeric"
                    onChange={(event) =>
                      setSalaryForm((form) => ({
                        ...form,
                        month: event.target.value,
                      }))
                    }
                    required
                  />
                </label>
                <label>
                  <span>Өдөр</span>
                  <input
                    type="number"
                    value={salaryForm.day}
                    min={1}
                    max={31}
                    inputMode="numeric"
                    onChange={(event) =>
                      setSalaryForm((form) => ({
                        ...form,
                        day: event.target.value,
                      }))
                    }
                    required
                  />
                </label>
                <label>
                  <span>Цаг</span>
                  <input
                    type="number"
                    value={salaryForm.hour}
                    min={0}
                    max={23}
                    inputMode="numeric"
                    onChange={(event) =>
                      setSalaryForm((form) => ({
                        ...form,
                        hour: event.target.value,
                      }))
                    }
                    required
                  />
                </label>
                <label>
                  <span>Минут</span>
                  <input
                    type="number"
                    value={salaryForm.minute}
                    min={0}
                    max={59}
                    inputMode="numeric"
                    onChange={(event) =>
                      setSalaryForm((form) => ({
                        ...form,
                        minute: event.target.value,
                      }))
                    }
                    required
                  />
                </label>
                <button disabled={salarySaving}>
                  {salarySaving ? "Хадгалж байна..." : "Хадгалах"}
                </button>
              </form>
              <div className="salary-schedule-status">
                <span>
                  <small>ТОВЛОСОН ЦАГ</small>
                  <strong>
                    {salary?.schedule
                      ? formatDate(salary.schedule.scheduledAt)
                      : "Товлоогүй"}
                  </strong>
                </span>
                <span className={salaryScheduleDue ? "due" : ""}>
                  <small>ТӨЛӨВ</small>
                  <strong>
                    {salary?.schedule
                      ? salaryScheduleDue
                        ? "Цалин таслагдсан"
                        : "Цаг хүлээж байна"
                      : "Идэвхгүй"}
                  </strong>
                </span>
                <span>
                  <small>RUN</small>
                  <strong>{salary?.run ? salary.run.status : "—"}</strong>
                </span>
              </div>
            </section>

            <div className="admin-metrics salary-metrics">
              <article>
                <small>ЦАЛИНГИЙН ХҮН</small>
                <strong>{salary?.stats.userCount ?? 0}</strong>
                <span>
                  {salary?.stats.pendingCount ?? 0} хүлээгдэж байна ·{" "}
                  {salary?.stats.missingBankCount ?? 0} данс дутуу
                </span>
              </article>
              <article>
                <small>ХҮЛЭЭГДЭЖ БУЙ</small>
                <strong>{money.format(salary?.stats.pendingAmount ?? 0)}₮</strong>
                <span>Header дээр амьсгалж харагдана</span>
              </article>
              <article>
                <small>БУУСАН</small>
                <strong>{money.format(salary?.stats.paidAmount ?? 0)}₮</strong>
                <span>Хэрэглэгчийн pending алга болно</span>
              </article>
              <article>
                <small>ХОЙШЛУУЛСАН</small>
                <strong>{money.format(salary?.stats.postponedAmount ?? 0)}₮</strong>
                <span>Шинэ орлогод нэмэгдэнэ</span>
              </article>
            </div>

            <section className="admin-panel">
              <div className="admin-panel-heading">
                <div>
                  <p>ЦАЛИНГИЙН ЖАГСААЛТ</p>
                  <h2>Данс ба таслагдсан орлого</h2>
                </div>
                <input
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setSalaryPage(1);
                  }}
                  placeholder="Нэр, утас, банк хайх"
                />
              </div>
              <div className="salary-table-controls">
                <label>
                  <span>Төлөв</span>
                  <select
                    value={salaryStatusFilter}
                    onChange={(event) => {
                      setSalaryStatusFilter(
                        event.target.value as SalaryStatusFilter,
                      );
                      setSalaryPage(1);
                    }}
                  >
                    <option value="all">Бүгд</option>
                    <option value="pending">Хүлээгдэж байна</option>
                    <option value="paid">Цалин буусан</option>
                    <option value="postponed">Хойшлуулсан</option>
                    <option value="missingBank">Цалин буулгах боломжгүй</option>
                  </select>
                </label>
                <label>
                  <span>Банк</span>
                  <select
                    value={salaryBankFilter}
                    onChange={(event) => {
                      setSalaryBankFilter(event.target.value);
                      setSalaryPage(1);
                    }}
                  >
                    <option value="all">Бүх банк</option>
                    <option value="missing">Данс дутуу</option>
                    {salaryBankOptions.map((bank) => (
                      <option key={bank} value={bank}>
                        {bank}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Эрэмбэ</span>
                  <select
                    value={salarySort}
                    onChange={(event) => {
                      setSalarySort(event.target.value as SalarySort);
                      setSalaryPage(1);
                    }}
                  >
                    <option value="amountDesc">Дүн ихээс бага</option>
                    <option value="amountAsc">Дүн багаас их</option>
                    <option value="nameAsc">Нэрээр</option>
                    <option value="status">Төлөвөөр</option>
                  </select>
                </label>
              </div>
              <div className="salary-filter-chips">
                {query.trim() ? (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      setSalaryPage(1);
                    }}
                  >
                    Хайлт: {query}
                  </button>
                ) : null}
                {salaryStatusFilter !== "all" ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSalaryStatusFilter("all");
                      setSalaryPage(1);
                    }}
                  >
                    Төлөв:{" "}
                    {salaryStatusFilter === "missingBank"
                      ? "Цалин буулгах боломжгүй"
                      : salaryStatusFilter}
                  </button>
                ) : null}
                {salaryBankFilter !== "all" ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSalaryBankFilter("all");
                      setSalaryPage(1);
                    }}
                  >
                    Банк: {salaryBankFilter === "missing" ? "Данс дутуу" : salaryBankFilter}
                  </button>
                ) : null}
              </div>
              <div className="admin-table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Хэрэглэгч</th>
                      <th>Данс</th>
                      <th>Таслагдсан орлого</th>
                      <th>Ажил</th>
                      <th>Төлөв</th>
                      <th>Үйлдэл</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedSalaryEntries.length ? (
                      pagedSalaryEntries.map((entry) => {
                        const disabled = entry.status !== "PENDING";
                        return (
                          <tr
                            key={`${entry.runId}-${entry.userId}`}
                            className={entry.bankMissing ? "salary-bank-missing-row" : ""}
                          >
                            <td>
                              <strong>{entry.currentDisplayName}</strong>
                              <small>
                                {entry.phone
                                  ? `+976 ${entry.phone}`
                                  : entry.userId.slice(0, 10)}
                              </small>
                            </td>
                            <td>
                              <strong>
                                {entry.currentBankName ?? "Данс бүртгээгүй"}
                              </strong>
                              <small>
                                {entry.currentBankAccount ||
                                  "Дансны мэдээлэл алга"}
                              </small>
                              {entry.bankMissing ? (
                                <span className="salary-bank-warning">
                                  Цалин буулгах боломжгүй
                                </span>
                              ) : null}
                            </td>
                            <td className="income">{money.format(entry.amount)}₮</td>
                            <td>
                              {entry.verifiedCount}
                              {entry.carriedAmount ? (
                                <small>
                                  Өмнөхөөс {money.format(entry.carriedAmount)}₮
                                </small>
                              ) : null}
                            </td>
                            <td>
                              <span className={`salary-status ${entry.status.toLowerCase()}`}>
                                {salaryStatusLabel(entry.status)}
                              </span>
                            </td>
                            <td>
                              <div className="salary-row-actions">
                                <button
                                  type="button"
                                  className="paid"
                                  disabled={
                                    disabled ||
                                    entry.bankMissing ||
                                    actionLoading ===
                                      `${entry.runId}-${entry.userId}-paid`
                                  }
                                  onClick={() =>
                                    void updateSalaryEntry(
                                      entry.runId,
                                      entry.userId,
                                      "paid",
                                    )
                                  }
                                >
                                  Цалин буусан
                                </button>
                                <button
                                  type="button"
                                  className="postponed"
                                  disabled={
                                    disabled ||
                                    actionLoading ===
                                      `${entry.runId}-${entry.userId}-postponed`
                                  }
                                  onClick={() =>
                                    void updateSalaryEntry(
                                      entry.runId,
                                      entry.userId,
                                      "postponed",
                                    )
                                  }
                                >
                                  Хойшлуулсан
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td colSpan={6}>
                          <span className="salary-empty">
                            {salary?.entries.length
                              ? "Сонгосон filter-д тохирох мөр алга."
                              : "Товлосон цаг болохоор хэрэглэгчид энд орж ирнэ."}
                          </span>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="salary-pagination">
                <span>
                  {filteredSalaryEntries.length} мөр · {salaryCurrentPage}/
                  {salaryTotalPages}
                </span>
                <div>
                  <button
                    type="button"
                    disabled={salaryCurrentPage <= 1}
                    onClick={() =>
                      setSalaryPage((page) => Math.max(1, page - 1))
                    }
                  >
                    Өмнөх
                  </button>
                  <button
                    type="button"
                    disabled={salaryCurrentPage >= salaryTotalPages}
                    onClick={() =>
                      setSalaryPage((page) =>
                        Math.min(salaryTotalPages, page + 1),
                      )
                    }
                  >
                    Дараах
                  </button>
                </div>
              </div>
            </section>
          </>
        ) : null}

        {view === "permissions" ? (
          <section className="admin-panel">
            <div className="admin-panel-heading">
              <div>
                <p>ЭРХИЙН УДИРДЛАГА</p>
                <h2>Бүртгэлтэй хэрэглэгчид</h2>
              </div>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Нэр эсвэл утас"
              />
            </div>
            <div className="admin-user-grid">
              {filteredUsers.map((user) => (
                <article key={user.id}>
                  <div className="admin-user-top">
                    <span className="admin-avatar">
                      {user.photoDataUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={user.photoDataUrl} alt="" />
                      ) : (
                        user.displayName.slice(0, 1).toUpperCase()
                      )}
                    </span>
                    <span>
                      <strong>{user.displayName}</strong>
                      <small>+976 {user.phone}</small>
                    </span>
                    <i className={user.blocked ? "blocked" : "active"} />
                  </div>
                  <div className="admin-user-meta">
                    <span>
                      <small>ОРЛОГО</small>
                      <strong>{money.format(user.income)}₮</strong>
                    </span>
                    <span>
                      <small>АЖИЛ</small>
                      <strong>{user.verifiedCount}</strong>
                    </span>
                  </div>
                  <div className="admin-user-actions">
                    <button
                      onClick={() => {
                        setEditingUser(user);
                        setEditingPhone(user.phone);
                      }}
                    >
                      Дугаар солих
                    </button>
                    <button
                      className={user.blocked ? "unblock" : "block"}
                      disabled={actionLoading === `${user.id}-block`}
                      onClick={() =>
                        void updateUser(
                          user.id,
                          { blocked: !user.blocked },
                          "block",
                        )
                      }
                    >
                      {user.blocked ? "Unblock" : "Block"}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        ) : null}
      </section>

      {editingUser ? (
        <div className="admin-modal-backdrop" onMouseDown={() => setEditingUser(null)}>
          <form
            className="admin-modal"
            onMouseDown={(event) => event.stopPropagation()}
            onSubmit={(event) => {
              event.preventDefault();
              void updateUser(
                editingUser.id,
                { phone: editingPhone },
                "phone",
              );
            }}
          >
            <p>УТАСНЫ ДУГААР СОЛИХ</p>
            <h2>{editingUser.displayName}</h2>
            <label>
              <span>Шинэ дугаар</span>
              <div>
                <i>+976</i>
                <input
                  value={editingPhone}
                  onChange={(event) => setEditingPhone(event.target.value)}
                  inputMode="numeric"
                  required
                />
              </div>
            </label>
            <div>
              <button type="button" onClick={() => setEditingUser(null)}>
                Болих
              </button>
              <button disabled={actionLoading === `${editingUser.id}-phone`}>
                {actionLoading ? "Хадгалж байна..." : "Хадгалах"}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </main>
  );
}
