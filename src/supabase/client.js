import { isDemoMode } from '../demo/mode.js'
import { createDemoClient } from '../demo/client.js'
import { createClient } from '@supabase/supabase-js'
import { resolveSupabaseConfig, validateSupabaseConfig } from './config'

const { url: supabaseUrl, key: supabaseAnonKey } = resolveSupabaseConfig(import.meta.env)

export const configurationError = isDemoMode ? null : validateSupabaseConfig(supabaseUrl, supabaseAnonKey)

export const supabase = isDemoMode ? createDemoClient() : configurationError ? null : createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
})
