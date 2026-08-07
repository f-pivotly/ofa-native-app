import { useNavigate, useLocation } from "react-router-dom";
import { Box, Text, Loader, Center } from "@mantine/core";
import AppHeader from "./components/AppHeader";
import PageContent from "./pages/PageContent";

import { useNav } from "./hooks/useNav";
import { usePageDetails } from "./hooks/usePageDetails";
import { useAppConfig } from "./contexts/appConfigContext";
import { usePicklistCatalog } from "./hooks/usePicklistCatalog";
import { REQUIRED_PICKLISTS } from "./config/requiredPicklists";

export default function App() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { ready, error: configError, fromCache: configFromCache } = useAppConfig();
  const { loading: picklistsLoading, missing: missingPicklists } = usePicklistCatalog(REQUIRED_PICKLISTS);

  const { menuItems, defaultItem, loading: navLoading, fromCache: navFromCache } = useNav();
  const {
    pageData,
    loading: pageLoading,
    error: pageError,
    slug,
    loadPage,
    fromCache: pageFromCache,
  } = usePageDetails();

  // Phase 5 (OFFLINE_FIRST_PLAN.md §8) — true whenever any part of the shell
  // (config, nav, or the active page) is showing a cached response instead
  // of a fresh one.
  const usingCachedShell = configFromCache || navFromCache || pageFromCache;

  // ── Waiting for APP_CONFIG from parent ────────────────────────────────────
  if (!ready && !configError) {
    return (
      <Center
        style={{
          height: "100vh",
          flexDirection: "column",
          gap: 12,
          background: "#141414",
        }}
      >
        <Loader color="red" size="sm" />
        <Text size="xs" c="#666">
          Waiting for configuration…
        </Text>
      </Center>
    );
  }

  // ── Config error ──────────────────────────────────────────────────────────
  if (configError) {
    return (
      <Center
        style={{
          height: "100vh",
          flexDirection: "column",
          gap: 8,
          background: "#141414",
        }}
      >
        <Text size="xs" c="#ef4444" fw={600}>
          Configuration error
        </Text>
        <Text size="xs" c="#666">
          {configError}
        </Text>
      </Center>
    );
  }

  // ── Waiting for the required-picklist catalog to load ─────────────────────
  if (picklistsLoading) {
    return (
      <Center
        style={{
          height: "100vh",
          flexDirection: "column",
          gap: 12,
          background: "#141414",
        }}
      >
        <Loader color="red" size="sm" />
        <Text size="xs" c="#666">
          Loading picklist catalog…
        </Text>
      </Center>
    );
  }

  // ── One or more required picklists failed to load — block the app rather
  // than render decision-critical surfaces with unknown/incomplete state ────
  if (missingPicklists.length > 0) {
    return (
      <Center
        style={{
          height: "100vh",
          flexDirection: "column",
          gap: 8,
          background: "#141414",
        }}
      >
        <Text size="xs" c="#ef4444" fw={600}>
          Configuration error — missing required picklists
        </Text>
        <Text size="xs" c="#666" ta="center" maw={420}>
          {missingPicklists.join(", ")}
        </Text>
      </Center>
    );
  }

  // ── Derive active nav item from URL, fall back to default ─────────────────
  const activeItem =
    menuItems.find((n) => n.path === pathname) ?? defaultItem ?? null;

  const resolvedSlug = activeItem?.page_slug ?? null;

  function handleNav(navItem) {
    navigate(navItem.path);
    loadPage(navItem.page_slug);
  }

  function handleRetry() {
    if (resolvedSlug) loadPage(resolvedSlug);
  }

  return (
    <Box
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100vh",
        overflow: "hidden",
        fontFamily: "'Inter', -apple-system, sans-serif",
        fontSize: 13,
      }}
    >
      <AppHeader
        menuItems={menuItems}
        activeSlug={resolvedSlug}
        onNav={handleNav}
        navLoading={navLoading}
      />

      {usingCachedShell && (
        <Box
          py={4}
          style={{
            textAlign: "center",
            fontSize: 11,
            fontWeight: 600,
            color: "#92400e",
            background: "#fef3c7",
            borderBottom: "1px solid #fde68a",
            flexShrink: 0,
          }}
        >
          Offline — showing cached data
        </Box>
      )}

      {activeItem ? (
        <PageContent
          pageData={pageData}
          loading={pageLoading}
          error={pageError}
          slug={slug}
          onRetry={handleRetry}
        />
      ) : (
        <Box
          style={{
            height: "80vh",
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            fontSize: 24,
            fontWeight: "bold",
            opacity: 0.7,
          }}
        >
          Select navigation item above
        </Box>
      )}
    </Box>
  );
}
