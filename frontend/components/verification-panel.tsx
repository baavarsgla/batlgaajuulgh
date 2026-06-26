"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  BadgeCheck,
  KeyRound,
  MessageSquareText,
  Send,
  Smartphone,
} from "lucide-react";
import { SlideToAction } from "./slide-to-action";
import type { VerificationStatus } from "./types";
import { ArrowIcon, CheckIcon, CopyIcon, PhoneIcon } from "./ui-icons";

interface ActiveSession {
  sessionId: string;
  phone: string;
  shortcode: string;
  text: string;
  smsUri: string;
  displayInstruction: string;
  expiresAt: string;
  status: VerificationStatus;
}

interface VerificationPanelProps {
  onChanged: () => void;
}

function formatRemaining(milliseconds: number) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1_000));
  return `${Math.floor(seconds / 60)
    .toString()
    .padStart(2, "0")}:${(seconds % 60).toString().padStart(2, "0")}`;
}

const verificationSteps = [
  { label: "Дугаар оруулах", icon: Smartphone },
  { label: "SMS илгээх", icon: MessageSquareText },
  { label: "Баталгаажих", icon: BadgeCheck },
] as const;

function VerificationStepper({ currentStep }: { currentStep: number }) {
  return (
    <ol
      className="verification-stepper"
      aria-label="Баталгаажуулалтын алхам"
    >
      {verificationSteps.map((step, index) => {
        const stepNumber = index + 1;
        const state =
          stepNumber < currentStep
            ? "completed"
            : stepNumber === currentStep
              ? "active"
              : "upcoming";
        const StepIcon = step.icon;

        return (
          <li
            key={step.label}
            className={state}
            aria-current={state === "active" ? "step" : undefined}
          >
            <span className="verification-step-marker">
              <span className="verification-step-ring ring-one" />
              <span className="verification-step-ring ring-two" />
              <span className="verification-step-ring ring-three" />
              <StepIcon aria-hidden="true" />
              <span className="verification-step-number">{stepNumber}</span>
            </span>
            <span className="verification-step-label">{step.label}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function VerificationPanel({ onChanged }: VerificationPanelProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const [phone, setPhone] = useState("");
  const [session, setSession] = useState<ActiveSession | null>(null);
  const [now, setNow] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copiedField, setCopiedField] = useState<
    "shortcode" | "code" | null
  >(null);
  const [sliderResetKey, setSliderResetKey] = useState(0);

  const remainingMs = useMemo(
    () => (session ? Date.parse(session.expiresAt) - now : 0),
    [session, now],
  );
  const sessionId = session?.sessionId;
  const sessionStatus = session?.status;
  const sessionExpiresAt = session?.expiresAt;

  useEffect(() => {
    if (!sessionExpiresAt || sessionStatus !== "PENDING") return;

    const clock = window.setInterval(() => {
      setNow(Date.now());
    }, 1_000);

    return () => window.clearInterval(clock);
  }, [sessionExpiresAt, sessionStatus]);

  useEffect(() => {
    if (!sessionId || sessionStatus !== "PENDING") return;

    let disposed = false;
    const activeSessionId = sessionId;

    async function checkStatus() {
      try {
        const response = await fetch(
          `/api/verify/${encodeURIComponent(activeSessionId)}`,
          { cache: "no-store" },
        );
        const result = (await response.json()) as {
          status?: VerificationStatus;
          expiresAt?: string;
          error?: string;
        };

        if (!response.ok) {
          throw new Error(result.error ?? "Төлөв шалгаж чадсангүй.");
        }

        if (!disposed && result.status) {
          setSession((current) =>
            current
              ? {
                  ...current,
                  status: result.status!,
                  expiresAt: result.expiresAt ?? current.expiresAt,
                }
              : current,
          );

          if (result.status !== "PENDING") onChanged();
        }
      } catch (reason) {
        if (!disposed) {
          setError(
            reason instanceof Error
              ? reason.message
              : "Төлөв шалгаж чадсангүй.",
          );
        }
      }
    }

    const poller = window.setInterval(checkStatus, 3_000);
    const expiryCheck = window.setTimeout(
      checkStatus,
      Math.max(0, Date.parse(sessionExpiresAt ?? "") - Date.now()) + 50,
    );
    return () => {
      disposed = true;
      window.clearInterval(poller);
      window.clearTimeout(expiryCheck);
    };
  }, [sessionExpiresAt, sessionId, sessionStatus, onChanged]);

  async function startVerification() {
    if (loading) return;
    if (!formRef.current?.reportValidity()) {
      setSliderResetKey((current) => current + 1);
      return;
    }

    setError("");
    setCopiedField(null);
    setLoading(true);

    try {
      const response = await fetch("/api/verify/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone }),
      });
      const result = (await response.json()) as ActiveSession & {
        error?: string;
      };

      if (!response.ok) {
        throw new Error(result.error ?? "Баталгаажуулалт эхэлсэнгүй.");
      }

      setSession(result);
      setNow(Date.now());
      onChanged();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Баталгаажуулалт эхэлсэнгүй.",
      );
      setSliderResetKey((current) => current + 1);
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
  }

  async function copyValue(
    field: "shortcode" | "code",
    value: string,
  ) {
    await navigator.clipboard.writeText(value);
    setCopiedField(field);
    window.setTimeout(() => {
      setCopiedField((current) => (current === field ? null : current));
    }, 1_500);
  }

  function reset() {
    setSession(null);
    setError("");
    setPhone("");
    setSliderResetKey((current) => current + 1);
  }

  return (
    <div className="work-grid work-grid-single">
      {!session ? (
        <section className="work-form-card work-simple-card glass-panel">
          <form
            ref={formRef}
            onSubmit={handleSubmit}
            className="verification-form simple-verification-form"
          >
            <VerificationStepper currentStep={1} />

            <div className="phone-input">
              <span>+976</span>
              <input
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                aria-label="Утасны дугаар"
                inputMode="numeric"
                placeholder="9911 2233"
                required
              />
            </div>

            {error ? <p className="form-error">{error}</p> : null}

            <SlideToAction
              key={sliderResetKey}
              actionLabel="Үргэлжлүүлэх"
              ariaLabel="Баруун тийш гүйлгэж үргэлжлүүлэх"
              loading={loading}
              loadingLabel="Үүсгэж байна..."
              onComplete={startVerification}
            />
          </form>
        </section>
      ) : (
        <section className="instruction-card work-session-card glass-panel">
          <div className="session-state">
            <div className="session-topline">
              <span className={`status-chip ${session.status.toLowerCase()}`}>
                <span />
                {session.status === "PENDING"
                  ? "Хүлээгдэж байна"
                  : session.status === "VERIFIED"
                    ? "Баталгаажсан"
                    : "Хугацаа дууссан"}
              </span>
              <span className="countdown">
                {session.status === "PENDING"
                  ? formatRemaining(remainingMs)
                  : "--:--"}
              </span>
            </div>

            <VerificationStepper
              currentStep={session.status === "VERIFIED" ? 3 : 2}
            />

            {session.status === "VERIFIED" ? (
              <div className="result-state success">
                <span className="result-icon">
                  <span className="result-icon-ring ring-one" aria-hidden="true" />
                  <span className="result-icon-ring ring-two" aria-hidden="true" />
                  <span className="result-icon-ring ring-three" aria-hidden="true" />
                  <CheckIcon />
                </span>
                <p className="section-kicker">АМЖИЛТТАЙ</p>
                <h3>Ажил дууслаа</h3>
                <p className="success-message">
                  Ажлыг дуусгаж дансанд тань 40₮ амжилттай нэмлээ.
                </p>
                <div className="success-slide-action">
                  <SlideToAction
                    key={`success-${session.sessionId}`}
                    actionLabel="Okey"
                    ariaLabel="Баруун тийш гүйлгэж хаах"
                    loading={false}
                    loadingLabel="Хааж байна..."
                    onComplete={reset}
                  />
                </div>
              </div>
            ) : session.status === "EXPIRED" ? (
              <div className="result-state expired">
                <span className="result-icon">×</span>
                <p className="section-kicker">SESSION ДУУССАН</p>
                <h3>Хугацаа дууслаа.</h3>
                <p>Шинэ код үүсгэн дахин оролдоно уу.</p>
                <button className="secondary-button" onClick={reset}>
                  Дахин оролдох
                </button>
              </div>
            ) : (
              <>
                <div
                  className="instruction-copy"
                  style={{ marginTop: "48px" }}
                  aria-label="SMS баталгаажуулалтын мэдээлэл"
                >
                  <div className="instruction-value-item">
                    <span className="instruction-value-icon" aria-hidden="true">
                      <Send />
                    </span>
                    <span className="instruction-value-content">
                      <span className="instruction-value-label">
                        Илгээх дугаар
                      </span>
                      <strong>{session.shortcode}</strong>
                    </span>
                    <button
                      className={`instruction-copy-button ${
                        copiedField === "shortcode" ? "copied" : ""
                      }`}
                      type="button"
                      aria-label="Илгээх дугаар хуулах"
                      title={
                        copiedField === "shortcode"
                          ? "Хууллаа"
                          : "Илгээх дугаар хуулах"
                      }
                      onClick={() =>
                        copyValue("shortcode", session.shortcode)
                      }
                    >
                      {copiedField === "shortcode" ? (
                        <CheckIcon />
                      ) : (
                        <CopyIcon />
                      )}
                    </button>
                  </div>

                  <div className="instruction-value-item code-item">
                    <span className="instruction-value-icon" aria-hidden="true">
                      <KeyRound />
                    </span>
                    <span className="instruction-value-content">
                      <span className="instruction-value-label">Код</span>
                      <strong>{session.text}</strong>
                    </span>
                    <button
                      className={`instruction-copy-button ${
                        copiedField === "code" ? "copied" : ""
                      }`}
                      type="button"
                      aria-label="OTP код хуулах"
                      title={
                        copiedField === "code" ? "Хууллаа" : "OTP код хуулах"
                      }
                      onClick={() => copyValue("code", session.text)}
                    >
                      {copiedField === "code" ? (
                        <CheckIcon />
                      ) : (
                        <CopyIcon />
                      )}
                    </button>
                  </div>
                </div>

                <a className="sms-link" href={session.smsUri}>
                  <span className="button-orb">
                    <PhoneIcon />
                  </span>
                  <span>
                    <strong>SMS апп нээх</strong>
                    <small>Гар утаснаас шууд илгээх</small>
                  </span>
                  <ArrowIcon />
                </a>

                <div className="polling-note">
                  <span className="pulse-dot" />
                  <span>Төлөвийг 3 секунд тутам автоматаар шалгаж байна</span>
                </div>
              </>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
