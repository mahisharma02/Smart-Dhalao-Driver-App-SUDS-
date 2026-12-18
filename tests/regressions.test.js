import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateSupabaseConfig, resolveSupabaseConfig } from '../src/supabase/config.js'
import { calculateDistance, formatDistance, hasArrived } from '../src/services/DistanceCalculator.js'
import { cacheActiveAssignment, getCachedActiveAssignment } from '../src/services/LocalStorageService.js'

test('configuration rejects missing values and privileged keys', () => {
  assert.match(validateSupabaseConfig(undefined, undefined), /VITE_SUPABASE_URL/)
  assert.match(validateSupabaseConfig('https://example.supabase.co', 'sb_secret_fake'), /secret/)
  const fakeRole = 'header.' + btoa(JSON.stringify({ role: 'service_role' })) + '.signature'
  assert.match(validateSupabaseConfig('https://example.supabase.co', fakeRole), /privileged/)
  assert.match(validateSupabaseConfig('http://example.com', 'sb_publishable_fake'), /HTTPS/)
})
test('configuration accepts public keys', () => {
  assert.equal(validateSupabaseConfig('https://example.supabase.co', 'sb_publishable_fake'), null)
  const fakeAnon = 'header.' + btoa(JSON.stringify({ role: 'anon' })) + '.signature'
  assert.equal(validateSupabaseConfig('https://example.supabase.co', fakeAnon), null)
})
test('GPS distance handles identical points, invalid coordinates and numeric strings', () => {
  assert.equal(calculateDistance(28.5, 77.2, 28.5, 77.2), 0)
  assert.equal(calculateDistance(null, 77, 28, 77), null)
  assert.equal(calculateDistance('28oops', 77, 28, 77), null)
  assert.equal(calculateDistance(91, 77, 28, 77), null)
  assert.ok(Math.abs(calculateDistance(0, 0, 0, 1) - 111.195) < 0.01)
  assert.equal(formatDistance('1.2'), '1.2 km')
  assert.equal(formatDistance('0'), '0 m')
  assert.equal(hasArrived(28.5, 77, 28.5001, 77), true)
  assert.equal(hasArrived(28.5, 77, 28.51, 77), false)
})
test('cached active assignment is driver-scoped and can be cleared', () => {
  const storage = new Map()
  globalThis.localStorage = {
    getItem: k => storage.get(k) ?? null, setItem: (k,v) => storage.set(k,v), removeItem: k => storage.delete(k)
  }
  cacheActiveAssignment({id:'trip-1',driver_id:'driver-1'})
  assert.equal(getCachedActiveAssignment('driver-1').id, 'trip-1')
  assert.equal(getCachedActiveAssignment('driver-2'), null)
  assert.equal(getCachedActiveAssignment(), null)
  cacheActiveAssignment(null)
  assert.equal(getCachedActiveAssignment('driver-1'), null)
  delete globalThis.localStorage
})

test('Vercel fallback uses a valid existing public config; partial overrides fail', () => {
  const fallback = resolveSupabaseConfig({})
  assert.equal(validateSupabaseConfig(fallback.url, fallback.key), null)
  const partial = resolveSupabaseConfig({ VITE_SUPABASE_URL: 'https://alternate.supabase.co' })
  assert.match(validateSupabaseConfig(partial.url, partial.key), /VITE_SUPABASE_URL/)
  const override = resolveSupabaseConfig({ VITE_SUPABASE_URL: 'https://alternate.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test' })
  assert.equal(override.url, 'https://alternate.supabase.co')
  assert.equal(override.key, 'sb_publishable_test')
})
