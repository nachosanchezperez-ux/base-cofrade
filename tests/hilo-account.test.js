import test from 'node:test'
import assert from 'node:assert/strict'
import { hiloAccountsEnabled } from '../lib/hilo-account.js'
import { getHiddenChallenge, makeHiddenProgress } from '../lib/hilo-hidden-game.js'
import { ACCOUNT_GAME_PREFIX, validAccountProgress, readAccountProgress, restoreAccountProgress, validAccountStreak } from '../lib/hilo-account-progress.js'

const today = '2026-12-07'
function storage() {
  const data = new Map()
  return { getItem: key => data.has(key) ? data.get(key) : null, setItem: (key,value) => data.set(key,value) }
}
function completed(day = today) {
  const c = getHiddenChallenge(day, 'daily')
  const p = makeHiddenProgress(c)
  p.rounds[0] = { guesses: [c.words[0].answer], hints: [], status: 'won' }
  p.finished = true
  return { challenge_id: c.id, day_key: day, mode: 'daily', progress: p }
}
test('preview flag is fail-closed, including production', () => {
  assert.equal(hiloAccountsEnabled({ VERCEL_ENV:'production', PUBLIC_HILO_ACCOUNTS_ENABLED:'true' }), false)
  assert.equal(hiloAccountsEnabled({ VERCEL_ENV:'preview' }), false)
  assert.equal(hiloAccountsEnabled({ VERCEL_ENV:'preview', PUBLIC_HILO_ACCOUNTS_ENABLED:'true' }), false)
  const testRef = 'ijdswwqsrfgiinklulgf'
  const preview = { VERCEL_ENV:'preview', PUBLIC_HILO_ACCOUNTS_ENABLED:'true', HILO_ACCOUNT_TEST_PROJECT_REF:testRef, NEXT_PUBLIC_SUPABASE_URL:'https://' + testRef + '.supabase.co' }
  assert.equal(hiloAccountsEnabled(preview), true)
  assert.equal(hiloAccountsEnabled({...preview, NEXT_PUBLIC_SUPABASE_URL:'https://kcevwkucqzcyrqaimyhl.supabase.co'}), false)
  assert.equal(hiloAccountsEnabled({...preview, HILO_ACCOUNT_TEST_PROJECT_REF:'kcevwkucqzcyrqaimyhl', NEXT_PUBLIC_SUPABASE_URL:'https://kcevwkucqzcyrqaimyhl.supabase.co'}), false)
  assert.equal(hiloAccountsEnabled({...preview, VERCEL_ENV:'production'}), false)
})
test('backup accepts completed known challenges but never future or malformed rows', () => {
  assert.equal(validAccountProgress(completed(), today), true)
  assert.equal(validAccountProgress(completed('2026-12-08'), today), false)
  assert.equal(validAccountProgress({...completed(), challenge_id:'unknown'}, today), false)
  assert.equal(validAccountProgress({...completed(), progress:{finished:true}}, today), false)
})
test('restore preserves preexisting local progress and is idempotent', () => {
  const db = storage(), row = completed()
  assert.equal(restoreAccountProgress(db,[row],today),1)
  assert.equal(restoreAccountProgress(db,[row],today),0)
  assert.deepEqual(readAccountProgress(db,today),[row])
  db.setItem(ACCOUNT_GAME_PREFIX + row.challenge_id,'local')
  assert.equal(restoreAccountProgress(db,[row],today),0)
  assert.equal(db.getItem(ACCOUNT_GAME_PREFIX + row.challenge_id),'local')
})
test('streak record excludes future dates and impossible counts', () => {
  assert.equal(validAccountStreak({date:today,count:2,best:3},today),true)
  assert.equal(validAccountStreak({date:'2026-12-08',count:2,best:3},today),false)
  assert.equal(validAccountStreak({date:today,count:5,best:3},today),false)
})
