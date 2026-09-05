import { createContext, useContext, useEffect, useState, useCallback } from "react";
import { AuthApi } from "../api/auth.api";
import { tokenStore } from "../api/client";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true); // true while we check for an existing session on load

  // On first load, if tokens are already in localStorage (from a previous
  // session), fetch the real profile — never trust a decoded-on-the-client
  // JWT payload for this, GET /auth/me is the source of truth.
  useEffect(() => {
    (async () => {
      if (!tokenStore.getAccess()) {
        setLoading(false);
        return;
      }
      try {
        const me = await AuthApi.me();
        setUser(me);
      } catch {
        tokenStore.clear();
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const login = useCallback(async (email, password, role) => {
    await AuthApi.login({ email, password, role });
    const me = await AuthApi.me();
    setUser(me);
    return me;
  }, []);

  const signup = useCallback(async (name, email, password) => {
    await AuthApi.signup({ name, email, password });
    // Every signup is now a full customer_portal account (own Customer
    // record) — the signup response's user shape is narrow (id/name/email/
    // role only, no customerId), so fetch the real profile the same way
    // login() does rather than seeding state with a partial object.
    const me = await AuthApi.me();
    setUser(me);
    return me;
  }, []);

  const loginWithPortalToken = useCallback(async (token) => {
    const portalUser = await AuthApi.verifyPortalLink(token);
    setUser(portalUser);
    return portalUser;
  }, []);

  const logout = useCallback(async () => {
    await AuthApi.logout();
    setUser(null);
  }, []);

  const refreshMe = useCallback(async () => {
    const me = await AuthApi.me();
    setUser(me);
    return me;
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, signup, logout, refreshMe, loginWithPortalToken }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
