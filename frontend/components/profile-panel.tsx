"use client";

import Image from "next/image";
import {
  Building2,
  Camera,
  Check,
  ChevronDown,
  CreditCard,
  LogOut,
  Save,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import {
  ChangeEvent,
  FormEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  BANK_OPTIONS,
  type BankName,
  type UserProfile,
} from "@/lib/profile-types";
import type { AuthUser } from "@/lib/auth";
import bankStyles from "./profile-bank-picker.module.css";
import { PhoneChangePanel } from "./phone-change-panel";

interface ProfilePanelProps {
  loginUsername: string;
  loginPhone: string | null;
  profile: UserProfile;
  loading: boolean;
  onSaved: (profile: UserProfile) => void;
  onPhoneChanged: (user: AuthUser) => void;
  onLogout: () => void;
}

const BANK_MARKS: Record<BankName, string> = {
  "Хаан Банк": "ХА",
  "Төрийн Банк": "ТБ",
  "Голомт Банк": "ГЛ",
  "Хас Банк": "ХБ",
  "Худалдаа хөгжлийн Банк": "ХХБ",
  "M-Банк": "M",
  Monpay: "MP",
};

function bankType(bank: BankName) {
  return bank === "Monpay" ? "Дижитал хэтэвч" : "Банкны данс";
}

function loadImage(dataUrl: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new window.Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Зургийг нээж чадсангүй."));
    image.src = dataUrl;
  });
}

function readFile(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Зургийг уншиж чадсангүй."));
    reader.readAsDataURL(file);
  });
}

async function resizeProfilePhoto(file: File) {
  if (!file.type.startsWith("image/")) {
    throw new Error("Зөвхөн зураг сонгоно уу.");
  }
  if (file.size > 8 * 1024 * 1024) {
    throw new Error("Зургийн хэмжээ 8MB-аас бага байна.");
  }

  const image = await loadImage(await readFile(file));
  const size = 420;
  const sourceSize = Math.min(image.naturalWidth, image.naturalHeight);
  const sourceX = (image.naturalWidth - sourceSize) / 2;
  const sourceY = (image.naturalHeight - sourceSize) / 2;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Зургийг боловсруулах боломжгүй байна.");

  context.drawImage(
    image,
    sourceX,
    sourceY,
    sourceSize,
    sourceSize,
    0,
    0,
    size,
    size,
  );
  return canvas.toDataURL("image/jpeg", 0.82);
}

export function ProfilePanel({
  loginUsername,
  loginPhone,
  profile,
  loading,
  onSaved,
  onPhoneChanged,
  onLogout,
}: ProfilePanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bankPickerRef = useRef<HTMLDivElement>(null);
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(
    profile.photoDataUrl,
  );
  const [bankName, setBankName] = useState<BankName | "">(
    profile.bankName ?? "",
  );
  const [bankAccount, setBankAccount] = useState(profile.bankAccount);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [bankPickerOpen, setBankPickerOpen] = useState(false);

  useEffect(() => {
    function closeBankPicker(event: PointerEvent) {
      if (
        bankPickerRef.current &&
        !bankPickerRef.current.contains(event.target as Node)
      ) {
        setBankPickerOpen(false);
      }
    }

    function closeBankPickerWithKeyboard(event: KeyboardEvent) {
      if (event.key === "Escape") setBankPickerOpen(false);
    }

    document.addEventListener("pointerdown", closeBankPicker);
    document.addEventListener("keydown", closeBankPickerWithKeyboard);
    return () => {
      document.removeEventListener("pointerdown", closeBankPicker);
      document.removeEventListener("keydown", closeBankPickerWithKeyboard);
    };
  }, []);

  async function handlePhotoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setError("");
    setMessage("");
    try {
      setPhotoDataUrl(await resizeProfilePhoto(file));
    } catch (photoError) {
      setError(
        photoError instanceof Error
          ? photoError.message
          : "Зургийг боловсруулах боломжгүй байна.",
      );
    }
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName,
          photoDataUrl,
          bankName: bankName || null,
          bankAccount,
        }),
      });
      const data = (await response.json()) as {
        profile?: UserProfile;
        error?: string;
      };
      if (!response.ok || !data.profile) {
        throw new Error(data.error ?? "Профайлыг хадгалж чадсангүй.");
      }

      onSaved(data.profile);
      setMessage("Мэдээлэл амжилттай хадгалагдлаа.");
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Профайлыг хадгалж чадсангүй.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="profile-page">

      <form className="profile-form" onSubmit={saveProfile}>
        <section className="profile-hero glass-panel">
          <span className="profile-hero-glow" aria-hidden="true" />
          <div className="profile-avatar-editor">
            <button
              className="profile-avatar-button"
              type="button"
              aria-label="Профайл зураг солих"
              onClick={() => fileInputRef.current?.click()}
            >
              {photoDataUrl ? (
                <Image
                  src={photoDataUrl}
                  alt="Профайл зураг"
                  fill
                  sizes="120px"
                  unoptimized
                />
              ) : (
                <span>{displayName.slice(0, 1).toUpperCase()}</span>
              )}
              <i aria-hidden="true">
                <Camera />
              </i>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              hidden
              onChange={handlePhotoChange}
            />
          </div>

          <div className="profile-hero-copy">
            <span className="profile-active-chip">
              <i />
              ИДЭВХТЭЙ
            </span>
            <h2>{displayName || loginUsername}</h2>
            <p>@{loginUsername}</p>
            <div className="profile-photo-actions">
              <button type="button" onClick={() => fileInputRef.current?.click()}>
                Зураг солих
              </button>
              {photoDataUrl ? (
                <button type="button" onClick={() => setPhotoDataUrl(null)}>
                  Арилгах
                </button>
              ) : null}
            </div>
          </div>
        </section>

        <section className="profile-section profile-information-section glass-panel">
          <div className="profile-section-heading">
            <span className="profile-section-icon">
              <UserRound />
            </span>
            <div>
              <h2>Мэдээлэл</h2>
              <p>Профайл зураг болон аккаунтын харагдах нэр.</p>
            </div>
            <span className="profile-section-index">01</span>
          </div>

          <label className="profile-field">
            <span>Аккаунт нэр</span>
            <input
              value={displayName}
              minLength={2}
              maxLength={40}
              required
              onChange={(event) => setDisplayName(event.target.value)}
              placeholder="Аккаунт нэр"
            />
            <small>Нэвтрэх нэр өөрчлөгдөхгүй: {loginUsername}</small>
          </label>
        </section>

        <section className="profile-section glass-panel">
          <div className="profile-section-heading">
            <span className="profile-section-icon">
              <ShieldCheck />
            </span>
            <div>
              <h2>Аюулгүй байдал</h2>
              <p>Нэвтрэх утасны дугаараа аюулгүй солино.</p>
            </div>
            <span className="profile-section-index">02</span>
          </div>
          <PhoneChangePanel
            currentPhone={loginPhone}
            onChanged={onPhoneChanged}
          />
        </section>

        <section className="profile-section glass-panel">
          <div className="profile-section-heading">
            <span className="profile-section-icon">
              <Building2 />
            </span>
            <div>
              <h2>Данс</h2>
              <p>Орлого хүлээн авах банк эсвэл хэтэвчээ сонгоно уу.</p>
            </div>
            <span className="profile-section-index">03</span>
          </div>

          <div className={`profile-bank-preview ${bankName ? "selected" : ""}`}>
            <span className="profile-bank-preview-icon">
              <CreditCard />
            </span>
            <span>
              <small>СОНГОСОН ДАНС</small>
              <strong>{bankName || "Банк сонгоогүй"}</strong>
              <p>{bankAccount || "Дансны дугаар оруулаагүй"}</p>
            </span>
          </div>

          <div className="profile-bank-grid">
            <div className="profile-field">
              <span id="bank-picker-label">Банк, хэтэвч</span>
              <div
                ref={bankPickerRef}
                className={`${bankStyles.picker} ${
                  bankPickerOpen ? bankStyles.open : ""
                }`}
              >
                <button
                  className={bankStyles.trigger}
                  type="button"
                  aria-labelledby="bank-picker-label"
                  aria-haspopup="listbox"
                  aria-expanded={bankPickerOpen}
                  onClick={() => setBankPickerOpen((open) => !open)}
                >
                  <span
                    className={`${bankStyles.mark} ${
                      bankName ? bankStyles.selectedMark : ""
                    }`}
                  >
                    {bankName ? BANK_MARKS[bankName] : <Building2 />}
                  </span>
                  <span className={bankStyles.value}>
                    <strong>{bankName || "Банк сонгох"}</strong>
                    <small>
                      {bankName
                        ? bankType(bankName)
                        : "Орлого хүлээн авах дансаа сонгоно уу"}
                    </small>
                  </span>
                  <ChevronDown className={bankStyles.chevron} />
                </button>

                {bankPickerOpen ? (
                  <div
                    className={bankStyles.menu}
                    role="listbox"
                    aria-labelledby="bank-picker-label"
                  >
                    <div className={bankStyles.menuHeading}>
                      <span>Банк сонгох</span>
                      <small>{BANK_OPTIONS.length} сонголт</small>
                    </div>
                    {BANK_OPTIONS.map((bank) => {
                      const selected = bankName === bank;
                      return (
                        <button
                          key={bank}
                          className={`${bankStyles.option} ${
                            selected ? bankStyles.optionSelected : ""
                          }`}
                          type="button"
                          role="option"
                          aria-selected={selected}
                          onClick={() => {
                            setBankName(bank);
                            setBankPickerOpen(false);
                          }}
                        >
                          <span className={bankStyles.mark}>
                            {BANK_MARKS[bank]}
                          </span>
                          <span className={bankStyles.optionCopy}>
                            <strong>{bank}</strong>
                            <small>{bankType(bank)}</small>
                          </span>
                          {selected ? <Check className={bankStyles.check} /> : null}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            </div>

            <label className="profile-field">
              <span>Данс</span>
              <input
                value={bankAccount}
                inputMode="numeric"
                maxLength={32}
                onChange={(event) => setBankAccount(event.target.value)}
                placeholder="Дансны дугаар"
              />
            </label>
          </div>
        </section>

        {error ? <p className="profile-feedback error">{error}</p> : null}
        {message ? (
          <p className="profile-feedback success">{message}</p>
        ) : null}

        <button
          className="profile-save-button"
          type="submit"
          disabled={saving || loading}
        >
          <Save />
          {saving ? "Хадгалж байна..." : "Хадгалах"}
        </button>
      </form>

      <button className="profile-logout-button" type="button" onClick={onLogout}>
        <LogOut />
        Гарах
      </button>
    </div>
  );
}
