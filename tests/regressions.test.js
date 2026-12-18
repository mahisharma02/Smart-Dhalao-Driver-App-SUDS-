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

import { notificationSecondsLeft, isPendingNotification } from '../src/utils/notificationState.js'
import { validateProofFile } from '../src/utils/proofValidation.js'

test('notification expiry respects UTC, timezone offsets and exact deadline', () => {
  const now = Date.parse('2026-01-01T00:00:00Z')
  assert.equal(notificationSecondsLeft({expires_at:'2026-01-01T00:05:00'}, now), 300)
  assert.equal(notificationSecondsLeft({expires_at:'2026-01-01T05:30:00+05:30'}, now), 0)
  assert.equal(notificationSecondsLeft({expires_at:'invalid'}, now), 0)
})
test('only an unexpired pending notification for the correct driver and assignment can open', () => {
  const now = Date.parse('2026-01-01T00:00:00Z')
  const row = {driver_id:'d1',status:'pending',expires_at:'2026-01-01T00:01:00Z',assignments:{status:'pending'}}
  assert.equal(isPendingNotification(row,'d1',now), true)
  assert.equal(isPendingNotification(row,'d2',now), false)
  assert.equal(isPendingNotification({...row,assignments:{status:'accepted'}},'d1',now), false)
  assert.equal(isPendingNotification({...row,status:'rejected'},'d1',now), false)
  assert.equal(isPendingNotification(row,'d1',now+60000), false)
})
test('proof validation rejects unsupported, empty and oversized files', () => {
  for (const type of ['image/jpeg','image/png','image/webp']) assert.equal(validateProofFile({type,size:1024}), null)
  assert.match(validateProofFile({type:'application/pdf',size:10}), /JPEG/)
  assert.match(validateProofFile({type:'image/jpeg',size:0}), /non-empty/)
  assert.match(validateProofFile({type:'image/jpeg',size:21*1024*1024}), /20 MB/)
})

import { indiaMonthRange } from '../src/utils/monthRange.js'
test('monthly count uses India calendar boundary, including year rollover', () => {
  const x=indiaMonthRange(new Date('2025-12-31T18:30:00Z'))
  assert.equal(x.start,'2025-12-31T18:30:00.000Z')
  assert.equal(x.end,'2026-01-31T18:30:00.000Z')
  assert.equal(x.year,2026)
  assert.equal(x.month,0)
})
