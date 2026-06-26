"use client";

import Image from "next/image";
import { ArrowLeft, MessageSquareText, Phone, UserPlus } from "lucide-react";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import type { AuthUser } from "@/lib/auth";
import { SlideToAction } from "./slide-to-action";

interface LoginScreenProps {
  onLogin: (user: AuthUser) => void;
}

interface PhoneAuthSession {
  verificationId: string;
  phone: string;
  shortcode: string;
  text: string;
  smsUri: string;
  expiresAt: string;
  status: "PENDING" | "VERIFIED" | "EXPIRED";
}

function formatRemaining(milliseconds: number) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1_000));
  return `${Math.floor(seconds / 60)
    .toString()
    .padStart(2, "0")}:${(seconds % 60).toString().padStart(2, "0")}`;
}

export function LoginScreen({ onLogin }: LoginScreenProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const [phone, setPhone] = useState("");
  const [unregisteredPhone, setUnregisteredPhone] = useState("");
  const [session, setSession] = useState<PhoneAuthSession | null>(null);
  const [now, setNow] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [remember, setRemember] = useState(false);
  const [sliderResetKey, setSliderResetKey] = useState(0);

  const remainingMs = useMemo(
    () => (session ? Date.parse(session.expiresAt) - now : 0),
    [now, session],
  );

  useEffect(() => {
    if (!session || session.status !== "PENDING") return;
    const clock = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(clock);
  }, [session]);

  useEffect(() => {
    if (!session || session.status !== "PENDING") return;
    let disposed = false;
    const verificationId = session.verificationId;
    const expiresAt = session.expiresAt;

    async function checkStatus() {
      try {
        const response = await fetch(
          `/api/auth/phone/${encodeURIComponent(verificationId)}`,
          { cache: "no-store" },
        );
        const result = (await response.json()) as {
          status?: PhoneAuthSession["status"];
          expiresAt?: string;
          authenticated?: boolean;
          user?: AuthUser;
          error?: string;
        };
        if (!response.ok) {
          throw new Error(result.error ?? "Нэвтрэх төлөвийг шалгаж чадсангүй.");
        }
        if (disposed) return;
        if (result.authenticated && result.user) {
          onLogin(result.user);
          return;
        }
        if (result.status) {
          setSession((current) =>
            current
              ? {
                  ...current,
                  status: result.status!,
                  expiresAt: result.expiresAt ?? current.expiresAt,
                }
              : current,
          );
        }
      } catch (reason) {
        if (!disposed) {
          setError(
            reason instanceof Error
              ? reason.message
              : "Нэвтрэх төлөвийг шалгаж чадсангүй.",
          );
        }
      }
    }

    const poller = window.setInterval(checkStatus, 3_000);
    const expiry = window.setTimeout(
      checkStatus,
      Math.max(0, Date.parse(expiresAt) - Date.now()) + 100,
    );
    return () => {
      disposed = true;
      window.clearInterval(poller);
      window.clearTimeout(expiry);
    };
  }, [onLogin, session]);

  async function startPhoneLogin(createAccount = false) {
    if (loading) return;
    if (!createAccount && !formRef.current?.reportValidity()) {
      setSliderResetKey((current) => current + 1);
      return;
    }

    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/auth/phone/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: createAccount ? unregisteredPhone : phone,
          createAccount,
          remember,
        }),
      });
      const result = (await response.json()) as PhoneAuthSession & {
        needsRegistration?: boolean;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(result.error ?? "Нэвтрэх баталгаажуулалт эхэлсэнгүй.");
      }
      if (result.needsRegistration) {
        setUnregisteredPhone(result.phone);
        return;
      }

      setUnregisteredPhone("");
      setSession(result);
      setNow(Date.now());
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Нэвтрэх баталгаажуулалт эхэлсэнгүй.",
      );
      setSliderResetKey((current) => current + 1);
    } finally {
      setLoading(false);
    }
  }

  function reset() {
    setSession(null);
    setUnregisteredPhone("");
    setError("");
    setSliderResetKey((current) => current + 1);
  }

  return (
    <main className="login-stage">
      <div className="ambient ambient-one" />
      <div className="ambient ambient-two" />

      <section className="login-card phone-login-card glass-panel">
        <div className="login-logo">
          <Image
            src="/logo-cash.png"
            alt="Cash logo"
            width={900}
            height={483}
            priority
          />
        </div>

        <div className="login-copy">
          <p className="section-kicker">УТАСНЫ ДУГААРААР НЭВТРЭХ</p>
          <h2
            className={session ? "phone-login-session-title" : undefined}
            style={
              session
                ? {
                    maxWidth: "100%",
                    fontSize: "clamp(18px, 6vw, 30px)",
                    letterSpacing: "-0.045em",
                    lineHeight: 1.1,
                    whiteSpace: "nowrap",
                  }
                : undefined
            }
          >
            {unregisteredPhone
              ? "Сайн байна уу."
              : session
                ? "SMS Баталгаажуулалт"
                : "Тавтай морил."}
          </h2>
          <p>
            {unregisteredPhone
              ? "Таны энэ дугаар бүртгэлгүй байна."
              : session
                ? "Өөрийн утаснаас доорх дугаарт кодоо илгээнэ үү."
                : "Нууц үг шаардлагагүй. Утасны дугаараа баталгаажуулж нэвтэрнэ."}
          </p>
        </div>

        {unregisteredPhone ? (
          <div className="phone-registration-prompt">
            <span className="phone-auth-orb">
              <UserPlus />
            </span>
            <strong>+976 {unregisteredPhone}</strong>
            <p>
              Таны энэ дугаар бүртгэлгүй байгаа тул шинээр аккаунт
              үүсгүүлэх үү?
            </p>
            {error ? <p className="form-error">{error}</p> : null}
            <div className="phone-registration-actions">
              <button
                type="button"
                disabled={loading}
                onClick={() => void startPhoneLogin(true)}
              >
                {loading ? "Үүсгэж байна..." : "Тийм"}
              </button>
              <button type="button" disabled={loading} onClick={reset}>
                Үгүй
              </button>
            </div>
          </div>
        ) : session ? (
          <div className="phone-auth-session">
            <div className="phone-auth-session-topline">
              <button type="button" onClick={reset}>
                <ArrowLeft />
                Буцах
              </button>
              <span>{formatRemaining(remainingMs)}</span>
            </div>

            <span className="phone-auth-orb active">
              <span />
              <span />
              <MessageSquareText />
            </span>

            <div className="phone-auth-values">
              <div>
                <small>ИЛГЭЭХ ДУГААР</small>
                <strong>{session.shortcode}</strong>
              </div>
              <div>
                <small>КОД</small>
                <strong>{session.text}</strong>
              </div>
            </div>

            <a className="phone-auth-sms-link" href={session.smsUri}>
              <Phone />
              SMS апп нээх
            </a>
            {session.status === "EXPIRED" ? (
              <p className="form-error">
                Баталгаажуулах хугацаа дууслаа. Дахин оролдоно уу.
              </p>
            ) : (
              <p className="phone-auth-polling">
                <span />
                Баталгаажуулалтыг автоматаар шалгаж байна
              </p>
            )}
            {error ? <p className="form-error">{error}</p> : null}
          </div>
        ) : (
          <form
            ref={formRef}
            onSubmit={(event: FormEvent<HTMLFormElement>) =>
              event.preventDefault()
            }
            className="login-form phone-login-form"
          >
            <div className="phone-input">
              <span>+976</span>
              <input
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                aria-label="Утасны дугаар"
                inputMode="numeric"
                autoComplete="tel"
                placeholder="9911 2233"
                required
              />
            </div>
            <label className="remember-login-control">
              <input
                type="checkbox"
                checked={remember}
                onChange={(event) => setRemember(event.target.checked)}
              />
              <span>Сануулах</span>
            </label>
            {error ? <p className="form-error">{error}</p> : null}
            <SlideToAction
              key={sliderResetKey}
              actionLabel="Нэвтрэх"
              ariaLabel="Баруун тийш гүйлгэж нэвтрэх"
              loading={loading}
              loadingLabel="Шалгаж байна..."
              onComplete={() => void startPhoneLogin(false)}
            />
          </form>
        )}

        <div className="login-footnote">
          <span className="status-dot" />
          <span>Нууцлалтай холболт</span>
          <span className="footnote-line" />
          <span>60606300</span>
        </div>
      </section>
    </main>
  );
}
