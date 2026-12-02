import { createClient } from '@supabase/supabase-js'

// Public client credentials for the IGDKR project.
// Publishable (anon) keys are designed to be shipped in the browser; the
// database is protected by row-level security. They are kept here as a
// fallback so a deployment still works when the hosting environment variable
// is missing or mistyped.
const FALLBACK_URL = 'https://ndoaamjdvvsikaznfnmg.supabase.co'
const FALLBACK_KEY = 'sb_publishable_TxcXQBJL9BGmY8xCDS0u_g_RJ6nCg0x'

const envUrl = import.meta.env.VITE_SUPABASE_URL
const envKey = import.meta.env.VITE_SUPABASE_ANON_KEY

const CONFIGS = []
if (envUrl && envKey) CONFIGS.push({ url: envUrl, key: envKey })
if (!CONFIGS.some((c) => c.url === FALLBACK_URL && c.key === FALLBACK_KEY)) {
  CONFIGS.push({ url: FALLBACK_URL, key: FALLBACK_KEY })
}

export const isRemoteEnabled = CONFIGS.length > 0

const makeClient = ({ url, key }) => createClient(url, key, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    // Distinct storage keys keep GoTrue from warning when two candidate
    // clients briefly coexist during the API-key check.
    storageKey: `sb-igdkr-${key.slice(-6)}`,
  },
})

const isInvalidKeyError = (error) => Boolean(error) && (
  error.code === 'UNAUTHORIZED_INVALID_API_KEY'
  || /invalid api key/i.test(error.message || '')
)

let client = null
let clientPromise = null

// Pick the first working configuration. An invalid API key (typically a typo
// in the hosting environment variable) is skipped in favour of the next one;
// any other outcome (network error, RLS, ...) keeps the current client so the
// caller can surface the real problem and retry later.
async function resolveClient() {
  if (CONFIGS.length === 1) return makeClient(CONFIGS[0])
  let last = null
  for (const config of CONFIGS) {
    const candidate = makeClient(config)
    last = candidate
    try {
      const { error } = await candidate.from('app_state').select('id').eq('id', 'main').limit(1)
      if (!error || !isInvalidKeyError(error)) return candidate
    } catch {
      return candidate
    }
  }
  return last
}

export function getSupabase() {
  if (client) return Promise.resolve(client)
  if (!clientPromise) {
    clientPromise = resolveClient().then((resolved) => {
      client = resolved
      return resolved
    })
  }
  return clientPromise
}
