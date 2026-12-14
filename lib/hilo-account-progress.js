import { getHiddenChallenge, hiddenDaySerial, validHiddenProgress, madridHiddenDayKey } from './hilo-hidden-game.js'
import { hiddenArchiveDays } from './hilo-hidden-archive.js'

export const ACCOUNT_GAME_PREFIX = 'hc-hilo-escondido-v2:'
export const ACCOUNT_STREAK_KEY = 'hc-hilo-escondido-racha-v1'
export function validAccountProgress(row, today = madridHiddenDayKey()) {
  try {
    if (!['daily','expert'].includes(row.mode) || hiddenDaySerial(row.day_key) < 0 || hiddenDaySerial(row.day_key) > hiddenDaySerial(today)) return false
    const challenge = getHiddenChallenge(row.day_key, row.mode)
    return row.challenge_id === challenge.id && row.progress?.finished === true && validHiddenProgress(row.progress, challenge)
  } catch { return false }
}
export function readAccountProgress(storage, today = madridHiddenDayKey()) {
  const rows = []
  for (const day of [today, ...hiddenArchiveDays(today)]) {
    for (const mode of ['daily','expert']) {
      const challenge = getHiddenChallenge(day, mode)
      try {
        const progress = JSON.parse(storage.getItem(ACCOUNT_GAME_PREFIX + challenge.id) || 'null')
        const row = { challenge_id: challenge.id, day_key: day, mode, progress }
        if (validAccountProgress(row, today)) rows.push(row)
      } catch {}
    }
  }
  return rows
}
export function restoreAccountProgress(storage, rows, today = madridHiddenDayKey()) {
  let restored = 0
  for (const row of rows) {
    if (!validAccountProgress(row, today)) continue
    const key = ACCOUNT_GAME_PREFIX + row.challenge_id
    // Never overwrite a local game, even an unfinished one.
    if (storage.getItem(key) !== null) continue
    storage.setItem(key, JSON.stringify(row.progress))
    restored++
  }
  return restored
}
export function validAccountStreak(streak, today = madridHiddenDayKey()) {
  try {
    return Boolean(streak && Number.isInteger(streak.count) && Number.isInteger(streak.best)
      && streak.count >= 0 && streak.best >= streak.count && streak.best <= hiddenDaySerial(today) + 1
      && hiddenDaySerial(streak.date) >= 0 && hiddenDaySerial(streak.date) <= hiddenDaySerial(today))
  } catch { return false }
}
