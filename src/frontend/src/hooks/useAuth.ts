import { useInternetIdentity } from "@caffeineai/core-infrastructure";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

/**
 * Sign-in / sign-out surface for the directory. Wraps `useInternetIdentity`
 * so the header and the admin gate share one behavior: signing out also
 * clears every cached backend query.
 */
export function useAuth() {
  const {
    identity,
    login,
    clear,
    isAuthenticated,
    isInitializing,
    isLoggingIn,
    isLoginError,
    loginError,
  } = useInternetIdentity();
  const queryClient = useQueryClient();

  const signIn = useCallback(() => {
    login();
  }, [login]);

  const signOut = useCallback(() => {
    clear();
    queryClient.clear();
  }, [clear, queryClient]);

  const principalId = identity ? identity.getPrincipal().toString() : null;

  return {
    principalId,
    isAuthenticated,
    isInitializing,
    isLoggingIn,
    isLoginError,
    loginError,
    signIn,
    signOut,
  };
}
