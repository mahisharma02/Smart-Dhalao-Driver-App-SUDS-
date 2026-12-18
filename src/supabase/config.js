import { publicSupabaseConfig } from './publicConfig.js'

// Only public browser credentials belong in VITE_* variables.
export function validateSupabaseConfig(url, key) {
  if (!url?.trim() || !key?.trim()) {
    return 'Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (or VITE_SUPABASE_PUBLISHABLE_KEY) in your deployment environment.'
  }
  try {
    const parsed = new URL(url)
    if (!['https:', 'http:'].includes(parsed.protocol)) throw new Error()
    if (parsed.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)) throw new Error()
  } catch {
    return 'VITE_SUPABASE_URL must be a valid HTTPS project URL (HTTP is allowed only for local development).'
  }
  if (key.startsWith('sb_secret_')) return 'Never use a Supabase secret key in frontend configuration.'
  try {
    const payload = key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const role = JSON.parse(atob(payload)).role
    if (role !== 'anon') return 'Use the public anon or publishable key, not a privileged Supabase key.'
  } catch {
    // Current publishable keys are not JWTs.
    if (!key.startsWith('sb_publishable_')) return 'VITE_SUPABASE_ANON_KEY must be a public anon JWT or publishable key.'
  }
  return null
}

// Keep the URL and key paired: a partially configured custom project must fail
// visibly instead of combining credentials from two different projects.
export function resolveSupabaseConfig(env = {}) {
  const url = env.VITE_SUPABASE_URL?.trim()
  const key = (env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY)?.trim()
  if (!url && !key) return publicSupabaseConfig
  return { url, key }
}
