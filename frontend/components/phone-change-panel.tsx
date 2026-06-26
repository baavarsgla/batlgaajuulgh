"use client";

import { Check, MessageSquareText, Phone } from "lucide-react";
import { useEffect, useState } from "react";
import type { AuthUser } from "@/lib/auth";

interface PhoneChangePanelProps {
  currentPhone: string | null;
  onChanged: (user: AuthUser) => void;
}

interface ChangeSession {
  verificationId: string;
  phone: string;
  shortcode: string;
  text: string;
  smsUri: string;
  expiresAt: string;
  status: "PENDING" | "VERIFIED" | "EXPIRED";
}

export function PhoneChangePanel({
  currentPhone,
  onChanged,
}: PhoneChangePanelProps) {
  const [stage, setStage] = useState<"current" | "new">(
    currentPhone ? "current" : "new",
  );
  const [currentInput, setCurrentInput] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [proofId, setProofId] = useState<string | null>(null);
  const [session, setSession] = useState<ChangeSession | null>(null);
  const [loading, setLoading] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!session || session.status !== "PENDING") return;
    let disposed = false;
    const verificationId = session.verificationId;

    async function checkStatus() {
      try {
        const response = await fetch(
          `/api/profile/phone/${encodeURIComponent(verificationId)}`,
          { cache: "no-store" },
        );
        const result = (await response.json()) as {
          status?: ChangeSession["status"];
          proofId?: string;
          changed?: boolean;
          user?: AuthUser;
          error?: string;
        };
        if (!response.ok) {
          throw new Error(result.error ?? "Төлөв шалгаж чадсангүй.");
        }
        if (disposed) return;
        if (result.changed && result.user) {
          setCompleted(true);
          setSession(null);
          onChanged(result.user);
        } else if (result.status === "VERIFIED" && result.proofId) {
          setProofId(result.proofId);
          setStage("new");
          setSession(null);
          setError("");
        } else if (result.status) {
          setSession((current) =>
            current ? { ...current, status: result.status! } : current,
          );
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
    return () => {
      disposed = true;
      window.clearInterval(poller);
    };
  }, [onChanged, session]);

  async function startVerification() {
    const phone = stage === "current" ? currentInput : newPhone;
    if (!phone.trim() || loading) return;

    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/profile/phone/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage, phone, proofId }),
      });
      const result = (await response.json()) as ChangeSession & {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(result.error ?? "Баталгаажуулалт эхэлсэнгүй.");
      }
      setSession(result);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Баталгаажуулалт эхэлсэнгүй.",
      );
    } finally {
      setLoading(false);
    }
  }

  if (completed) {
    return (
      <div className="phone-change-complete">
        <span><Check /></span>
        <div>
          <strong>Утасны дугаар шинэчлэгдлээ</strong>
          <p>Шинэ дугаараараа дараагийн удаа нэвтэрнэ.</p>
        </div>
      </div>
    );
  }

  if (session) {
    return (
      <div className="phone-change-session">
        <div className="phone-change-session-title">
          <span><MessageSquareText /></span>
          <div>
            <strong>
              {stage === "current" ? "Хуучин дугаар" : "Шинэ дугаар"}
            </strong>
            <p>+976 {session.phone}</p>
          </div>
        </div>
        <div className="phone-change-values">
          <span>
            <small>ИЛГЭЭХ ДУГААР</small>
            <strong>{session.shortcode}</strong>
          </span>
          <span>
            <small>КОД</small>
            <strong>{session.text}</strong>
          </span>
        </div>
        <a href={session.smsUri}><Phone />SMS апп нээх</a>
        <p className="phone-change-waiting">
          {session.status === "PENDING" ? (
            <>
              <i />Баталгаажуулалтыг автоматаар шалгаж байна
            </>
          ) : (
            "Баталгаажуулах хугацаа дууслаа"
          )}
        </p>
        {session.status === "EXPIRED" ? (
          <button
            className="phone-change-retry"
            type="button"
            onClick={() => {
              setSession(null);
              setError("");
            }}
          >
            Дахин оролдох
          </button>
        ) : null}
        {error ? <p className="form-error">{error}</p> : null}
      </div>
    );
  }

  return (
    <div className="phone-change-panel">
      <div className="phone-change-progress">
        <span className={stage === "current" ? "active" : "completed"}>
          <i>{proofId || !currentPhone ? <Check /> : "1"}</i>
          Хуучин дугаар
        </span>
        <b />
        <span className={stage === "new" ? "active" : ""}>
          <i>2</i>
          Шинэ дугаар
        </span>
      </div>
      <div className="phone-change-copy">
        <strong>
          {stage === "current"
            ? "Одоогийн дугаараа баталгаажуулах"
            : "Шинэ дугаараа оруулах"}
        </strong>
        <p>
          {stage === "current"
            ? "Эхлээд одоогийн дугаараа SMS-ээр баталгаажуулна."
            : currentPhone
              ? "Хуучин дугаар баталгаажлаа. Одоо шинэ дугаараа баталгаажуулна."
              : "Энэ аккаунтад утас холбоогүй тул шинэ дугаараа баталгаажуулна."}
        </p>
      </div>
      <div className="phone-change-input">
        <span>+976</span>
        <input
          value={stage === "current" ? currentInput : newPhone}
          onChange={(event) =>
            stage === "current"
              ? setCurrentInput(event.target.value)
              : setNewPhone(event.target.value)
          }
          inputMode="numeric"
          autoComplete="tel"
          placeholder={stage === "current" ? "Одоогийн дугаар" : "Шинэ дугаар"}
        />
      </div>
      <button
        className="phone-change-start"
        type="button"
        disabled={loading}
        onClick={() => void startVerification()}
      >
        {loading ? "Эхлүүлж байна..." : "Баталгаажуулах"}
      </button>
      {error ? <p className="form-error">{error}</p> : null}
    </div>
  );
}
