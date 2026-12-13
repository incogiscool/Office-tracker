// Auth session + the caller's context (`my_context`), shared through React context.
import type { Session } from "@supabase/supabase-js";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as AppleAuthentication from "expo-apple-authentication";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "./api";
import { stopGeofencing } from "./geofence";
import { randomNonce, sha256Hex } from "./nonce";
import { clearPresence, clearQueue, flushQueue } from "./queue";
import { supabase, supabaseConfigured } from "./supabase";
import type { MyContext } from "./types";

export const CONTEXT_KEY = ["context"] as const;

export type AppleSignInResult = "signed_in" | "cancelled";

export interface SessionValue {
  /** False until the stored session has been read. */
  ready: boolean;
  session: Session | null;
  userId: string | null;
  context: MyContext | undefined;
  contextLoading: boolean;
  contextError: Error | null;
  /**
   * True between joining/creating a group and finishing the location/notification steps, so
   * the auth gate keeps the user in onboarding even though they now have a group.
   */
  setupPending: boolean;
  beginSetup: () => void;
  finishSetup: () => void;
  signInWithApple: () => Promise<AppleSignInResult>;
  sendEmailCode: (email: string) => Promise<void>;
  verifyEmailCode: (email: string, code: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** Refetch `my_context`; resolves with the fresh value. */
  refreshContext: () => Promise<MyContext | undefined>;
}

const SessionContext = createContext<SessionValue | null>(null);

function isCancel(err: unknown): boolean {
  return (err as { code?: string } | null)?.code === "ERR_REQUEST_CANCELED";
}

/** Clears everything tied to this device's tracking: regions, queued events, last presence. */
export async function resetLocalTracking(): Promise<void> {
  await stopGeofencing().catch(() => undefined);
  await clearQueue().catch(() => undefined);
  await clearPresence().catch(() => undefined);
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(!supabaseConfigured);
  const [setupPending, setSetupPending] = useState(false);

  useEffect(() => {
    if (!supabaseConfigured) return;
    let alive = true;
    supabase.auth
      .getSession()
      .then(({ data }) => alive && setSession(data.session))
      .finally(() => alive && setReady(true));
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      if (!next) queryClient.removeQueries();
    });
    return () => {
      alive = false;
      data.subscription.unsubscribe();
    };
  }, [queryClient]);

  const userId = session?.user.id ?? null;

  const contextQuery = useQuery({
    queryKey: [...CONTEXT_KEY],
    queryFn: api.myContext,
    enabled: userId != null,
    staleTime: 30_000,
  });

  const refreshContext = useCallback(async () => {
    await queryClient.refetchQueries({ queryKey: CONTEXT_KEY, type: "active" });
    return queryClient.getQueryData<MyContext>(CONTEXT_KEY);
  }, [queryClient]);

  const signInWithApple = useCallback(async (): Promise<AppleSignInResult> => {
    // Apple gets the SHA-256 of the nonce; Supabase gets the raw one and hashes it to compare.
    const rawNonce = randomNonce(32);
    let credential: AppleAuthentication.AppleAuthenticationCredential;
    try {
      credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
        nonce: sha256Hex(rawNonce),
      });
    } catch (err) {
      if (isCancel(err)) return "cancelled";
      throw err;
    }
    if (!credential.identityToken) throw new Error("Apple didn't return an identity token.");
    const { error } = await supabase.auth.signInWithIdToken({
      provider: "apple",
      token: credential.identityToken,
      nonce: rawNonce,
    });
    if (error) throw error;
    // Apple shares the name only on the very first sign-in; keep it if we got it.
    const name = [credential.fullName?.givenName, credential.fullName?.familyName]
      .filter((s): s is string => !!s && s.trim().length > 0)
      .join(" ")
      .trim()
      .slice(0, 30);
    if (name) await api.updateProfile({ name }).catch(() => undefined);
    return "signed_in";
  }, []);

  const sendEmailCode = useCallback(async (email: string) => {
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: { shouldCreateUser: true },
    });
    if (error) throw error;
  }, []);

  const verifyEmailCode = useCallback(async (email: string, code: string) => {
    const { error } = await supabase.auth.verifyOtp({
      email: email.trim().toLowerCase(),
      token: code.replace(/\s+/g, ""),
      type: "email",
    });
    if (error) throw error;
  }, []);

  const signOut = useCallback(async () => {
    // Send what we can first; whatever is left belongs to this account and is discarded.
    await Promise.race([flushQueue().catch(() => undefined), new Promise((r) => setTimeout(r, 3000))]);
    await resetLocalTracking();
    setSetupPending(false);
    await supabase.auth.signOut({ scope: "local" });
    queryClient.clear();
  }, [queryClient]);

  const value = useMemo<SessionValue>(
    () => ({
      ready,
      session,
      userId,
      context: userId ? contextQuery.data : undefined,
      contextLoading: userId != null && contextQuery.isPending,
      contextError: contextQuery.error,
      setupPending,
      beginSetup: () => setSetupPending(true),
      finishSetup: () => setSetupPending(false),
      signInWithApple,
      sendEmailCode,
      verifyEmailCode,
      signOut,
      refreshContext,
    }),
    [
      ready,
      session,
      userId,
      contextQuery.data,
      contextQuery.isPending,
      contextQuery.error,
      setupPending,
      signInWithApple,
      sendEmailCode,
      verifyEmailCode,
      signOut,
      refreshContext,
    ],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const v = useContext(SessionContext);
  if (!v) throw new Error("useSession must be used inside <SessionProvider>");
  return v;
}
