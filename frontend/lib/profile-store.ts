import "server-only";

import type { AuthUser } from "./auth";
import { getValue, setValue } from "./firebase";
import type { UserProfile } from "./profile-types";

interface StoredUserProfile extends UserProfile {
  userId: string;
  loginUsername: string;
}

function profilePath(userId: string) {
  return `profiles/${userId}`;
}

export function defaultUserProfile(user: AuthUser): UserProfile {
  return {
    displayName: user.username,
    photoDataUrl: null,
    bankName: null,
    bankAccount: "",
    updatedAt: null,
  };
}

export async function getUserProfile(user: AuthUser): Promise<UserProfile> {
  const stored = await getValue<StoredUserProfile>(profilePath(user.id));
  if (!stored) return defaultUserProfile(user);

  return {
    displayName: stored.displayName || user.username,
    photoDataUrl: stored.photoDataUrl || null,
    bankName: stored.bankName || null,
    bankAccount: stored.bankAccount || "",
    updatedAt: stored.updatedAt || null,
  };
}

export async function saveUserProfile(
  user: AuthUser,
  profile: UserProfile,
): Promise<UserProfile> {
  const savedProfile: UserProfile = {
    ...profile,
    updatedAt: new Date().toISOString(),
  };

  await setValue(profilePath(user.id), {
    ...savedProfile,
    userId: user.id,
    loginUsername: user.username,
  } satisfies StoredUserProfile);

  return savedProfile;
}
