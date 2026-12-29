import { QueryClient } from "@tanstack/react-query";

import type { AuthContextValue } from "@/auth/context";
import type { User } from "@/lib/types";

export function testQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });
}

export function stubAuth(
  user: User | null,
  overrides: Partial<AuthContextValue> = {},
): AuthContextValue {
  return {
    user,
    loading: false,
    register: async () => {},
    login: async () => {},
    logout: async () => {},
    reload: async () => {},
    startEmailVerification: async () => {},
    verifyEmail: async () => {},
    resendVerificationCode: async () => {},
    startPasswordReset: async () => {},
    resendPasswordResetCode: async () => {},
    confirmPasswordResetCode: async () => ({ secondCodeSent: false }),
    startPasswordChange: async () => {},
    confirmPasswordWriteCode: async () => {},
    resendPasswordWriteCode: async () => {},
    changePassword: async () => {},
    signOutOtherDevices: async () => {},
    validatePassword: async () => ({ valid: true, failures: [] }),
    ...overrides,
  };
}
