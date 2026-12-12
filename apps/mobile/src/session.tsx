import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  type ReactNode,
} from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as SecureStore from "expo-secure-store";
import {
  accounts,
  accountRequest,
  ApiError,
  loginSchema,
  registerSchema,
  userProfileSchema,
} from "@atharv/contracts";
import { z } from "zod";

const base = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, "") || "";
export function apiAddress() {
  if (!base)
    throw new Error("Set EXPO_PUBLIC_API_URL to a reachable API address.");
  return base;
}
export type Language = "en" | "hi";
export type Profile = z.infer<typeof userProfileSchema>;
const credentials = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
});
const refreshKey = "atharv.reader.refresh";
let access = "";
let rotation: Promise<string> | undefined;
let onExpired: (() => void) | undefined;
async function remember(tokens: z.infer<typeof credentials>) {
  await SecureStore.setItemAsync(refreshKey, tokens.refreshToken, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  access = tokens.accessToken;
  return access;
}
async function rotate() {
  const token = await SecureStore.getItemAsync(refreshKey);
  if (!token) return "";
  try {
    return await remember(
      await accountRequest(
        apiAddress(),
        "/auth/mobile/refresh",
        "POST",
        credentials,
        { refreshToken: token },
      ),
    );
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      await SecureStore.deleteItemAsync(refreshKey);
      access = "";
      onExpired?.();
      return "";
    }
    throw err;
  }
}
function refresh() {
  rotation ??= rotate().finally(() => {
    rotation = undefined;
  });
  return rotation;
}
export async function authorized<T>(operation: (token: string) => Promise<T>) {
  const previous = access;
  try {
    return await operation(previous);
  } catch (err) {
    if (!(err instanceof ApiError) || err.status !== 401) throw err;
    const next = access && access !== previous ? access : await refresh();
    if (!next)
      throw new Error("Your session has expired. Please sign in again.");
    return operation(next);
  }
}
export function request<T>(
  path: string,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  schema: z.ZodType<T>,
  body?: unknown,
) {
  return authorized((token) =>
    accountRequest(apiAddress(), path, method, schema, body, token),
  );
}
export function message(err: unknown) {
  return err instanceof Error
    ? err.message
    : "The request failed. Please try again.";
}
const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false, staleTime: 15000 },
    mutations: { retry: false },
  },
});
const Session = createContext<{
  profile: Profile | null;
  setProfile: (profile: Profile) => void;
  loading: boolean;
  restoreError: string;
  restore: () => Promise<void>;
  signIn: (email: string, password: string, name?: string) => Promise<void>;
  signOut: () => Promise<void>;
} | null>(null);
export function SessionProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true),
    [restoreError, setRestoreError] = useState("");
  const restore = useCallback(async () => {
    setLoading(true);
    setRestoreError("");
    try {
      if (await refresh())
        setProfile(await request("/users/me", "GET", userProfileSchema));
    } catch (err) {
      setRestoreError(message(err));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    onExpired = () => {
      queryClient.clear();
      setProfile(null);
    };
    void restore();
    return () => {
      onExpired = undefined;
    };
  }, [restore]);
  async function signIn(email: string, password: string, name?: string) {
    const input = loginSchema.safeParse({ email: email.trim(), password });
    if (!input.success)
      throw new Error("Enter a valid email address and password.");
    if (name !== undefined) {
      const registration = registerSchema.safeParse({ ...input.data, name });
      if (!registration.success)
        throw new Error(
          "Enter a name and a password of at least 12 characters and at most 72 bytes.",
        );
      await accounts.register(apiAddress(), registration.data);
    }
    const tokens = await accountRequest(
      apiAddress(),
      "/auth/mobile/login",
      "POST",
      credentials,
      input.data,
    );
    await remember(tokens);
    const identity = await request("/users/me", "GET", userProfileSchema);
    queryClient.clear();
    setProfile(identity);
  }
  async function signOut() {
    await rotation;
    const refreshToken = await SecureStore.getItemAsync(refreshKey);
    if (refreshToken)
      await accountRequest(
        apiAddress(),
        "/auth/mobile/logout",
        "POST",
        z.null(),
        { refreshToken },
      );
    await SecureStore.deleteItemAsync(refreshKey);
    access = "";
    queryClient.clear();
    setProfile(null);
    setRestoreError("");
  }
  return (
    <QueryClientProvider client={queryClient}>
      <Session.Provider
        value={{
          profile,
          setProfile,
          loading,
          restoreError,
          restore,
          signIn,
          signOut,
        }}
      >
        {children}
      </Session.Provider>
    </QueryClientProvider>
  );
}
export function useSession() {
  const value = useContext(Session);
  if (!value) throw new Error("Missing session provider");
  return value;
}
export function useCopy() {
  const { profile } = useSession();
  return (en: string, hi: string) =>
    profile?.preferredLanguage === "hi" ? hi : en;
}
