import type { PasswordRule } from "./passwordRules";
import { createContext } from "react";

import type { User } from "@/lib/types";

export const RESET_UNCONFIGURED_ERROR = "PasswordResetUnconfiguredError";

export const PASSWORD_CHANGE_UNAVAILABLE_ERROR = "PasswordChangeUnavailableError";

export const PROFILE_LOAD_ERROR = "ProfileLoadError";

export function namedError(name: string, message: string): Error {
  const error = new Error(message);
  error.name = name;
  return error;
}

export interface AuthContextValue {
  user: User | null;
  loading: boolean;
  register(input: { email: string; password: string; displayName?: string }): Promise<void>;
  login(email: string, password: string): Promise<void>;
  logout(): Promise<void>;
  startEmailVerification(): Promise<void>;
  verifyEmail(code: string): Promise<void>;
  resendVerificationCode(): Promise<void>;
  startPasswordReset(email: string): Promise<void>;
  resendPasswordResetCode(): Promise<void>;
  confirmPasswordResetCode(code: string): Promise<{ secondCodeSent: boolean }>;
  startPasswordChange(): Promise<void>;
  confirmPasswordWriteCode(code: string): Promise<void>;
  resendPasswordWriteCode(): Promise<void>;
  changePassword(password: string): Promise<void>;
  signOutOtherDevices(): Promise<void>;
  reload(next?: User): Promise<void>;
  validatePassword(password: string): Promise<{ valid: boolean; failures: PasswordRule[] }>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export const UserContext = createContext<User | null>(null);
