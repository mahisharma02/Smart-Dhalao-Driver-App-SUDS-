import { createClient } from '@supabase/supabase-js'
import { resolveSupabaseConfig, validateSupabaseConfig } from './config'

const { url: supabaseUrl, key: supabaseAnonKey } = resolveSupabaseConfig(import.meta.env)

export const configurationError = validateSupabaseConfig(supabaseUrl, supabaseAnonKey)

export const supabase = configurationError ? null : createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
})
