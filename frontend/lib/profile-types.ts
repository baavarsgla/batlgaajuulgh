export const BANK_OPTIONS = [
  "Хаан Банк",
  "Төрийн Банк",
  "Голомт Банк",
  "Хас Банк",
  "Худалдаа хөгжлийн Банк",
  "M-Банк",
  "Monpay",
] as const;

export type BankName = (typeof BANK_OPTIONS)[number];

export interface UserProfile {
  displayName: string;
  photoDataUrl: string | null;
  bankName: BankName | null;
  bankAccount: string;
  updatedAt: string | null;
}
