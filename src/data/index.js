import axios from 'axios'
import { requestNewToken, setAuthToken } from '../helpers/PivotlyHelpers'

// ── API base derivation ──────────────────────────────────────────────────────
// The Portal delivers this app in a blob-URL iframe, so relative/root-relative
// URLs don't resolve — the API base must be the parent (Portal) origin plus
// the apiBaseUrl path the Portal injects at runtime. Falls back to the old
// hardcoded dev URL when running standalone (e.g. `npm run dev` outside the
// Portal), so local dev is unaffected.
function resolveApiBase() {
  const runtimeConfig = window.__PIVOTLY_RUNTIME_CONFIG__;
  if (!runtimeConfig?.apiBaseUrl) {
    return import.meta.env.VITE_API_BASE_URL || 'https://dev.pivotly.com/vm/api/v3'
  }

  let parentOrigin = ''
  try {
    parentOrigin = window.parent.location.origin
  } catch {
    // Cross-origin parent — location access throws.
  }
  if (!parentOrigin && document.referrer) {
    try {
      parentOrigin = new URL(document.referrer).origin
    } catch {
      // Malformed/empty referrer.
    }
  }

  if (!parentOrigin) {
    return import.meta.env.VITE_API_BASE_URL || 'https://dev.pivotly.com/vm/api/v3'
  }

  // This Pivotly instance serves the API under /vm (confirmed against the
  // real running app — e.g. https://dev.pivotly.com/vm/api/v3), but the
  // runtime-injected apiBaseUrl does not reliably include that prefix.
  // Ensure it's present rather than trusting the injected value as-is.
  const apiPath = runtimeConfig.apiBaseUrl.startsWith('/vm')
    ? runtimeConfig.apiBaseUrl
    : '/vm' + runtimeConfig.apiBaseUrl

  return parentOrigin + apiPath
}

// ── API config ────────────────────────────────────────────────────────────────
export const API_BASE_URL = resolveApiBase()
export const FILE_BASE_URL =
  import.meta.env.VITE_FILE_BASE_URL || 'http://localhost:3000/files'

// ── Axios instance ────────────────────────────────────────────────────────────
export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
})


// ── Bound token setter — callers pass just the token ────────────────────────
export const applyAuthToken = (token) => setAuthToken(api, token)

// ── Bound app-slug setter — sets x-app-slug on every outgoing request ────────
export const applyAppSlug = (appSlug) => {
  if (appSlug) {
    api.defaults.headers.common['x-app-slug'] = appSlug
  } else {
    delete api.defaults.headers.common['x-app-slug']
  }
}

// ── 401 interceptor — delegates token refresh to tokenHelper ─────────────────
api.interceptors.response.use(
  response => response,
  async error => {
    const original = error.config
    if (error.response?.status === 401 && !original._retry) {
      original._retry = true
      try {
        const newToken = await requestNewToken(api)
        original.headers['Authorization'] = `Bearer ${newToken}`
        return api(original)
      } catch (refreshError) {
        return Promise.reject(refreshError)
      }
    }
    return Promise.reject(error)
  }
)

// ── API calls ─────────────────────────────────────────────────────────────────
export async function fetchNavItems(appSlug) {
  const { data } = await api.get(`/native-apps/${appSlug}/resolve`)
  console.log('Fetched nav items:', data)
  return data?.data?.app?.pages
}

export async function fetchPageDetails(appSlug, pageSlug) {
  const { data } = await api.get(`/native-apps/${appSlug}/pages/${pageSlug}/resolve`)
  console.log('Fetched page details:', data)
  return data
}
export async function fetchPicklistValues(slug) {
  const { data } = await api.get(`/picklists/${slug}/values`)
  return data?.data ?? data ?? []
}

export async function fetchDomainRecords({ domain, system, appSlug, limit = 25, offset = 0, filters, sortCol, sortDir, countMode, forceMeta }) {
  const { data } = await api.post('/core-data-read', {
    parameters: {
      domain, system, app_slug: appSlug, limit, offset,
      ...(filters ? { filters } : {}),
      ...(sortCol ? { sort_col: sortCol } : {}),
      ...(sortDir ? { sort_dir: sortDir } : {}),
      ...(countMode ? { count_mode: countMode } : {}),
      ...(forceMeta ? { force_meta: forceMeta } : {}),
    },
  })
  return data
}

export function readTotalRecords(res) {
  return res?.pagination?.total_records ?? res?.meta?.total_records ?? 0
}
export async function fetchDomainRecordCount({ domain, system, appSlug, filters }) {
  const res = await fetchDomainRecords({
    domain, system, appSlug, filters,
    limit: 1, offset: 0,
    countMode: 'auto', forceMeta: true,
  })
  return readTotalRecords(res)
}

export async function createDomainRecord({ domain, system, appSlug, recordData }) {
  const { data } = await api.post('/core-data-write', {
    parameters: {
      domain,
      system,
      operation: 'insert',
      latency: 'synchronous',
      app_slug: appSlug,
    },
    data: recordData,
  })
  return data
}

export async function updateDomainRecord({ domain, system, appSlug, recordId, recordData }) {
  const { data } = await api.post('/core-data-write', {
    parameters: {
      domain,
      system,
      operation: 'update',
      latency: 'synchronous',
      app_slug: appSlug,
      core_record_id: recordId,
    },
    data: recordData,
  })
  return data
}

export async function deleteDomainRecord({ domain, system, appSlug, recordId }) {
  const { data } = await api.post('/core-data-write', {
    parameters: {
      domain,
      system,
      operation: 'delete',
      latency: 'synchronous',
      app_slug: appSlug,
      core_record_id: recordId,
    },
    data: {},
  })
  return data
}

