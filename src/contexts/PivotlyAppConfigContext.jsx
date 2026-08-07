import {
  useState,
  useEffect,
  useCallback,
  useMemo,
} from "react";
import { api, applyAuthToken, applyAppSlug } from "../data";
import { onTokenUpdated, requestNewToken } from "../helpers/PivotlyHelpers";
import { getShellCache, setShellCache } from "../data/offlineDb";
import { AppConfigContext, decodeJwtUser, MSG } from "./appConfigContext";

// Phase 5 (OFFLINE_FIRST_PLAN.md §8) — if the parent hasn't sent APP_CONFIG
// within this window, fall back to the last-known-good config instead of
// blocking forever.
const CONFIG_HANDSHAKE_TIMEOUT_MS = 3000;

// ── Provider ──────────────────────────────────────────────────────────────────

export function PivotlyAppConfigProvider({ children }) {
  const [config, setConfig] = useState({
    authToken: null,
    appSlug: null,
  });
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(null);
  const [fromCache, setFromCache] = useState(false);

  // ── Receive the initial config from parent ────────────────────────────────
  // The refresh half of the handshake (REFRESH_AUTH_TOKEN / AUTH_TOKEN_UPDATED)
  // is owned entirely by PivotlyHelpers.js — see the subscription below —
  // so this listener only ever needs to handle the one-time initial config.
  useEffect(() => {
    let settled = false;

    function applyConfig(authToken, appSlug, cached) {
      applyAuthToken(authToken);
      applyAppSlug(appSlug);
      setConfig({ authToken, appSlug, user: decodeJwtUser(authToken) });
      setReady(true);
      setFromCache(cached);
      setError(null); // clear any earlier malformed-message error now that a good config landed
    }

    function handleMessage(event) {
      if (!event.data?.type || event.data.type !== MSG.APP_CONFIG) return;

      const { authToken, appSlug } = event.data;

      if (!authToken || !appSlug) {
        // Only treat this as fatal if nothing cached has already gotten the
        // app running — a malformed late reply shouldn't knock out a shell
        // that's already rendering from a prior good config.
        if (!settled) {
          setError(
            `${MSG.APP_CONFIG} is missing required fields: authToken, appSlug`,
          );
        }
        return;
      }

      settled = true;
      applyConfig(authToken, appSlug, false);
      setShellCache("appConfig", { authToken, appSlug });
    }

    window.addEventListener("message", handleMessage);

    // ── Signal to parent that the app is ready to receive config ─────────────
    window.parent.postMessage({ type: MSG.APP_READY }, "*");

    // ── Handshake timeout — fall back to cache instead of blocking forever ───
    const timeoutId = setTimeout(() => {
      if (settled) return;
      getShellCache("appConfig").then((cached) => {
        if (settled || !cached) return; // no cache yet — stay on the blocking screen (nothing to fall back to)
        settled = true;
        applyConfig(cached.authToken, cached.appSlug, true);
      });
    }, CONFIG_HANDSHAKE_TIMEOUT_MS);

    return () => {
      window.removeEventListener("message", handleMessage);
      clearTimeout(timeoutId);
    };
  }, []);

  // ── Reflect refreshed tokens into React state. PivotlyHelpers.js owns the
  // actual REFRESH_AUTH_TOKEN / AUTH_TOKEN_UPDATED postMessage handshake
  // (including the axios 401 interceptor's calls into it); this only
  // subscribes so the UI (e.g. displayed user info) stays in sync.
  useEffect(() => {
    return onTokenUpdated((token) => {
      setConfig((prev) => ({ ...prev, authToken: token, user: decodeJwtUser(token) }));
    });
  }, []);

  // ── Request a refresh through the shared, single-in-flight helper ────────
  const requestTokenRefresh = useCallback(() => {
    return requestNewToken(api);
  }, []);

  const value = useMemo(
    () => ({ config, ready, error, fromCache, requestTokenRefresh }),
    [config, ready, error, fromCache, requestTokenRefresh],
  );

  return (
    <AppConfigContext.Provider value={value}>
      {children}
    </AppConfigContext.Provider>
  );
}
