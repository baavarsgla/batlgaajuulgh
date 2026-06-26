"use client";

import Image from "next/image";
import { Bell } from "lucide-react";
import {
  type CSSProperties,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { HistoryPanel } from "./history-panel";
import incomeStyles from "./income-card.module.css";
import { ProfilePanel } from "./profile-panel";
import { RevenueChart } from "./revenue-chart";
import type { HistoryRecord } from "./types";
import type { AuthUser } from "@/lib/auth";
import type { UserProfile } from "@/lib/profile-types";
import {
  HistoryIcon,
  HomeIcon,
  LogoutIcon,
  UserIcon,
  WalletIcon,
  WorkIcon,
} from "./ui-icons";
import { VerificationPanel } from "./verification-panel";

type ActiveView = "dashboard" | "work" | "history" | "profile";

interface DashboardShellProps {
  user: AuthUser;
  onUserChanged: (user: AuthUser) => void;
  onLogout: () => void;
}

interface SalaryStatus {
  currentIncome: number;
  carryAmount: number;
  cutoffAt: string | null;
  pendingPayout: number;
  pendingCutoffAt: string | null;
  pendingRunId: string | null;
  events: SalaryEvent[];
}

interface SalaryEvent {
  id: string;
  type: "CUT_OFF" | "PAID" | "POSTPONED" | "BANK_MISSING";
  amount: number;
  title: string;
  message: string;
  severity: "info" | "success" | "warning";
  createdAt: string;
  readAt: string | null;
}

const navigation = [
  { id: "dashboard" as const, label: "Нүүр", icon: HomeIcon },
  { id: "work" as const, label: "Ажил", icon: WorkIcon },
  { id: "history" as const, label: "Түүх", icon: HistoryIcon },
];

const moneyFormatter = new Intl.NumberFormat("mn-MN");

const mobileBalanceStyle: CSSProperties = {
  marginLeft: "auto",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "flex-end",
  gap: 10,
  padding: "0 1px",
};

const mobileBalanceValueStyle: CSSProperties = {
  display: "inline-flex",
  alignItems: "flex-start",
  gap: 2,
  lineHeight: 1,
  whiteSpace: "nowrap",
  fontFamily:
    "var(--font-geist-mono), var(--font-geist-sans), Arial, Helvetica, sans-serif",
  fontFeatureSettings: '"tnum"',
  fontVariantNumeric: "tabular-nums",
  textShadow:
    "0 0 16px rgba(255, 255, 255, 0.18), 0 1px 0 rgba(255, 255, 255, 0.1)",
};

const mobileBalanceAmountStyle: CSSProperties = {
  background:
    "linear-gradient(180deg, #ffffff 0%, #eef3f0 42%, #aeb8b3 100%)",
  backgroundClip: "text",
  color: "transparent",
  fontSize: 21,
  fontWeight: 750,
  letterSpacing: "-0.08em",
  WebkitBackgroundClip: "text",
  WebkitTextFillColor: "transparent",
};

const mobileBalanceCurrencyStyle: CSSProperties = {
  marginTop: 1,
  color: "#c6ceca",
  fontFamily: "var(--font-geist-sans), Arial, Helvetica, sans-serif",
  fontSize: 18,
  fontWeight: 800,
  letterSpacing: "-0.04em",
  textShadow: "none",
};

const mobileBalanceWalletStyle: CSSProperties = {
  width: 34,
  height: 34,
  display: "grid",
  placeItems: "center",
  flex: "0 0 34px",
  borderRadius: "50%",
  background:
    "radial-gradient(circle at 35% 24%, rgba(255, 255, 255, 0.18), transparent 48%), rgba(255, 255, 255, 0.055)",
  color: "#edf2ef",
  boxShadow:
    "inset 0 1px 0 rgba(255, 255, 255, 0.12), 0 0 16px rgba(255, 255, 255, 0.06)",
};

export function DashboardShell({
  user,
  onUserChanged,
  onLogout,
}: DashboardShellProps) {
  const username = user.username;
  const [activeView, setActiveView] = useState<ActiveView>("dashboard");
  const [records, setRecords] = useState<HistoryRecord[]>([]);
  const [salaryStatus, setSalaryStatus] = useState<SalaryStatus | null>(null);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profile, setProfile] = useState<UserProfile>({
    displayName: username,
    photoDataUrl: null,
    bankName: null,
    bankAccount: "",
    updatedAt: null,
  });

  const loadHistory = useCallback(async () => {
    try {
      const response = await fetch("/api/verify/history", {
        cache: "no-store",
      });
      if (!response.ok) return;
      const data = (await response.json()) as { records: HistoryRecord[] };
      setRecords(data.records);
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  const loadProfile = useCallback(async () => {
    try {
      const response = await fetch("/api/profile", { cache: "no-store" });
      if (!response.ok) return;
      const data = (await response.json()) as { profile: UserProfile };
      setProfile(data.profile);
    } finally {
      setProfileLoading(false);
    }
  }, []);

  const loadSalaryStatus = useCallback(async () => {
    try {
      const response = await fetch("/api/salary/status", {
        cache: "no-store",
      });
      if (!response.ok) return;
      setSalaryStatus((await response.json()) as SalaryStatus);
    } catch {
      return;
    }
  }, []);

  useEffect(() => {
    void loadHistory();
    void loadProfile();
    const timer = window.setTimeout(() => {
      void loadSalaryStatus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadHistory, loadProfile, loadSalaryStatus]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      void loadSalaryStatus();
    }, 20_000);
    return () => window.clearInterval(interval);
  }, [loadSalaryStatus]);

  const currentRecords = useMemo(() => {
    const cutoffAt = salaryStatus?.cutoffAt;
    if (!cutoffAt) return records;
    return records.filter(
      (record) => !record.verifiedAt || record.verifiedAt > cutoffAt,
    );
  }, [records, salaryStatus?.cutoffAt]);

  const metrics = useMemo(
    () => {
      const today = new Date().toDateString();
      const verifiedToday = currentRecords.filter(
        (record) =>
          record.status === "VERIFIED" &&
          record.verifiedAt &&
          new Date(record.verifiedAt).toDateString() === today,
      ).length;

      return {
        verifiedToday,
        incomeToday: verifiedToday * 40 + (salaryStatus?.carryAmount ?? 0),
      };
    },
    [currentRecords, salaryStatus?.carryAmount],
  );
  const headerIncome = Math.max(
    salaryStatus?.currentIncome ?? 0,
    metrics.incomeToday,
  );
  const pendingPayout = salaryStatus?.pendingPayout ?? 0;
  const formattedHeaderIncome = moneyFormatter.format(headerIncome);
  const formattedPendingPayout = moneyFormatter.format(pendingPayout);
  const salaryEvents = salaryStatus?.events ?? [];
  const salaryTimelineEvents: SalaryEvent[] = salaryEvents;
  const notificationEvents = salaryEvents.slice(0, 8);
  const latestSalaryEvent = salaryEvents[0] ?? null;
  const unreadNotificationCount = salaryEvents.filter(
    (event) => !event.readAt,
  ).length;
  const hasNotificationSignal = unreadNotificationCount > 0;

  async function markNotificationsRead() {
    if (!unreadNotificationCount) return;
    const readAt = new Date().toISOString();
    setSalaryStatus((current) =>
      current
        ? {
            ...current,
            events: current.events.map((event) => ({
              ...event,
              readAt: event.readAt ?? readAt,
            })),
          }
        : current,
    );

    try {
      const response = await fetch("/api/salary/status", {
        method: "PATCH",
        cache: "no-store",
      });
      if (!response.ok) return;
      setSalaryStatus((await response.json()) as SalaryStatus);
    } catch {
      return;
    }
  }

  function toggleNotifications() {
    const willOpen = !notificationsOpen;
    setNotificationsOpen(willOpen);
    if (willOpen) void markNotificationsRead();
  }

  async function refreshWorkData() {
    await Promise.all([loadHistory(), loadSalaryStatus()]);
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "DELETE" });
    onLogout();
  }

  return (
    <main className="dashboard-stage">
      <div className="ambient ambient-one" />
      <div className="ambient ambient-three" />

      <aside className="sidebar glass-panel">
        <div className="compact-brand">
          <span className="brand-mark">V</span>
          <span>VERIFY</span>
        </div>

        <nav aria-label="Үндсэн цэс">
          {navigation.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                className={`nav-button ${
                  activeView === item.id ? "active" : ""
                }`}
                onClick={() => setActiveView(item.id)}
                title={item.label}
              >
                <span className="nav-icon">
                  <Icon />
                </span>
                <span className="nav-label">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-account" title={profile.displayName}>
          <span className="sidebar-account-avatar">
            {profile.photoDataUrl ? (
              <Image
                src={profile.photoDataUrl}
                alt=""
                fill
                sizes="34px"
                unoptimized
              />
            ) : (
              profile.displayName.slice(0, 1).toUpperCase()
            )}
          </span>
          <span>
            <small>ACCOUNT</small>
            <strong>{profile.displayName}</strong>
          </span>
        </div>

        <button
          className="nav-button logout desktop-logout-button"
          onClick={logout}
          title="Гарах"
        >
          <span className="nav-icon">
            <LogoutIcon />
          </span>
          <span className="nav-label">Гарах</span>
        </button>

        <button
          className={`nav-button profile-nav-button ${
            activeView === "profile" ? "active" : ""
          }`}
          onClick={() => setActiveView("profile")}
          title="Профайл"
        >
          <span className="nav-icon">
            <UserIcon />
          </span>
          <span className="nav-label">Профайл</span>
        </button>
      </aside>

      <section className="dashboard-content">
        <header className="mobile-header glass-panel">
          <span className="mobile-logo-shell">
            <Image
              src="/logo-cash.png"
              alt="Cash logo"
              width={900}
              height={483}
              priority
            />
          </span>

          <span
            className="mobile-header-balance"
            aria-label={`${formattedHeaderIncome} төгрөг`}
            style={mobileBalanceStyle}
          >
            <strong
              className="mobile-header-balance-value"
              style={mobileBalanceValueStyle}
            >
              <span
                className="mobile-header-balance-amount"
                style={mobileBalanceAmountStyle}
              >
                {formattedHeaderIncome}
              </span>
              <span
                className="mobile-header-balance-currency"
                style={mobileBalanceCurrencyStyle}
              >
                ₮
              </span>
            </strong>
            {pendingPayout > 0 ? (
              <span
                className="mobile-header-pending-payout"
                title={
                  salaryStatus?.pendingCutoffAt
                    ? `Цалин таслагдсан: ${new Date(
                        salaryStatus.pendingCutoffAt,
                      ).toLocaleString("mn-MN")}`
                    : "Гүйлгээ хүлээгдэж байна"
                }
              >
                <i />
                {formattedPendingPayout}₮
              </span>
            ) : null}
            <span
              className="mobile-header-balance-wallet"
              aria-hidden="true"
              style={mobileBalanceWalletStyle}
            >
              <WalletIcon style={{ width: 19, height: 19 }} strokeWidth={1.9} />
            </span>
          </span>
          <span className="mobile-notification-wrap">
            <button
              type="button"
              className={`mobile-notification-button ${
                hasNotificationSignal ? "active" : ""
              }`}
              aria-label="Мэдэгдэл"
              aria-expanded={notificationsOpen}
              onClick={() => setNotificationsOpen((open) => !open)}
            >
              <Bell aria-hidden="true" />
              {hasNotificationSignal ? <i className="notification-dot" /> : null}
            </button>
            {notificationsOpen ? (
              <span className="mobile-notification-menu">
                <strong>Мэдэгдэл</strong>
                {pendingPayout > 0 ? (
                  <span className="notification-item pending">
                    <small>Цалин хүлээгдэж байна</small>
                    <b>{formattedPendingPayout}₮</b>
                  </span>
                ) : null}
                {notificationEvents.length ? (
                  notificationEvents.map((event) => (
                    <span
                      key={event.id}
                      className={`notification-item ${event.severity}`}
                    >
                      <small>{event.title}</small>
                      <b>{moneyFormatter.format(event.amount)}₮</b>
                      <em>{event.message}</em>
                    </span>
                  ))
                ) : pendingPayout === 0 ? (
                  <span className="notification-empty">
                    Одоогоор шинэ мэдэгдэл алга.
                  </span>
                ) : null}
              </span>
            ) : null}
          </span>
        </header>

        {activeView !== "dashboard" ? (
          <header className="dashboard-header">
            <div>
              <p className="section-kicker">
                {activeView === "work"
                  ? "VERIFY.MN"
                  : activeView === "profile"
                    ? "ТОХИРГОО"
                    : "БҮРТГЭЛ"}
              </p>
              <h1>
                {activeView === "work"
                  ? "Утас баталгаажуулах"
                  : activeView === "profile"
                    ? "Профайл"
                    : "Түүх"}
              </h1>
            </div>
          </header>
        ) : null}

        {activeView === "dashboard" ? (
          <div className="dashboard-overview">
            {pendingPayout > 0 ? (
              <article className="salary-client-card glass-panel">
                <span className="salary-client-card-icon">
                  <Bell aria-hidden="true" />
                </span>
                <div>
                  <p>ЦАЛИН ХҮЛЭЭГДЭЖ БАЙНА</p>
                  <h2>{formattedPendingPayout}₮</h2>
                  <span>
                    {latestSalaryEvent?.message ??
                      "Админ баталгаажуулах хүртэл энэ дүн түр тусдаа харагдана."}
                  </span>
                </div>
              </article>
            ) : null}
            <article className={`${incomeStyles.card} glass-panel`}>
              <div className={incomeStyles.top}>
                <div className={incomeStyles.copy}>
                  <span className={incomeStyles.badge}>
                    <span className={incomeStyles.dot} />
                    ӨНӨӨДӨР
                  </span>
                  <p className={incomeStyles.description}>
                    Нэг амжилттай баталгаажуулалт бүрээс 40₮.
                  </p>

                  <div className={incomeStyles.meta}>
                    <span className={incomeStyles.metaItem}>
                      <small>БАТАЛГААЖУУЛАЛТ</small>
                      <strong>{metrics.verifiedToday}</strong>
                    </span>
                    <i className={incomeStyles.separator} />
                    <span className={incomeStyles.metaItem}>
                      <small>НЭГЖ ОРЛОГО</small>
                      <strong>40₮</strong>
                    </span>
                  </div>
                </div>

                <div className={incomeStyles.visual}>
                  <span
                    className={`${incomeStyles.orbit} ${incomeStyles.outerOrbit}`}
                  />
                  <span
                    className={`${incomeStyles.orbit} ${incomeStyles.middleOrbit}`}
                  />
                  <span
                    className={`${incomeStyles.orbit} ${incomeStyles.innerOrbit}`}
                  />
                  <span className={incomeStyles.dotOrbit} aria-hidden="true">
                    <span className={incomeStyles.orbitDot} />
                  </span>
                  <div className={incomeStyles.total}>
                    <small>НИЙТ</small>
                    <strong>
                      {new Intl.NumberFormat("mn-MN").format(
                        metrics.incomeToday,
                      )}
                      ₮
                    </strong>
                    <span>
                      {metrics.verifiedToday} × 40₮
                    </span>
                  </div>
                </div>
              </div>

              <span className={incomeStyles.grid} aria-hidden="true" />

              <div className={incomeStyles.chartSection}>
                <RevenueChart
                  carriedAmount={salaryStatus?.carryAmount ?? 0}
                  records={currentRecords}
                />
              </div>
            </article>
            {salaryTimelineEvents.length ? (
              <article className="salary-client-timeline glass-panel">
                <div className="card-heading">
                  <div>
                    <p className="section-kicker">ЦАЛИНГИЙН ТҮҮХ</p>
                    <h2>Гүйлгээний timeline</h2>
                  </div>
                </div>
                <div className="salary-client-events">
                  {salaryTimelineEvents.map((event) => (
                    <div
                      key={event.id}
                      className={`salary-client-event ${event.severity}`}
                    >
                      <i />
                      <span>
                        <strong>{event.title}</strong>
                        <small>
                          {new Date(event.createdAt).toLocaleString("mn-MN")}
                        </small>
                        <em>{event.message}</em>
                      </span>
                      <b>{moneyFormatter.format(event.amount)}₮</b>
                    </div>
                  ))}
                </div>
              </article>
            ) : null}
          </div>
        ) : null}

        {activeView === "work" ? (
          <VerificationPanel onChanged={refreshWorkData} />
        ) : null}

        {activeView === "history" ? (
          <div className="history-stack">
            <HistoryPanel records={records} loading={historyLoading} />
            {salaryTimelineEvents.length ? (
              <article className="salary-client-timeline glass-panel">
                <div className="card-heading">
                  <div>
                    <p className="section-kicker">ЦАЛИНГИЙН ТҮҮХ</p>
                    <h2>Гүйлгээний timeline</h2>
                  </div>
                </div>
                <div className="salary-client-events">
                  {salaryTimelineEvents.map((event) => (
                    <div
                      key={event.id}
                      className={`salary-client-event ${event.severity}`}
                    >
                      <i />
                      <span>
                        <strong>{event.title}</strong>
                        <small>
                          {new Date(event.createdAt).toLocaleString("mn-MN")}
                        </small>
                        <em>{event.message}</em>
                      </span>
                      <b>{moneyFormatter.format(event.amount)}₮</b>
                    </div>
                  ))}
                </div>
              </article>
            ) : null}
          </div>
        ) : null}

        {activeView === "profile" ? (
          <ProfilePanel
            key={profileLoading ? "profile-loading" : "profile-ready"}
            loginUsername={username}
            loginPhone={user.phone}
            profile={profile}
            loading={profileLoading}
            onSaved={setProfile}
            onPhoneChanged={onUserChanged}
            onLogout={logout}
          />
        ) : null}
      </section>
    </main>
  );
}
