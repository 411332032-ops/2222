// Microphone level logic with no browser dependencies. The thresholds below are first guesses:
// microphones differ a lot, so tune them here after trying a real one.
export const CALIBRATION_MS = 1000 // measure the room before the trainee speaks
export const SPEAK_MARGIN_DB = 6 // this far above the room = someone is talking
export const LOUD_MARGIN_DB = 14 // this far above the room = loud enough
export const MIN_SPEAK_DB = -50 // absolute floors, so a silent room does not make whispers pass
export const MIN_LOUD_DB = -38
export const HOLD_MS = 500 // how long the level must stay loud enough
export const TIMEOUT_MS = 10000 // listening time before offering retry / skip

const WINDOW_MS = 200 // peak-hold window, so pauses between words do not break the hold
const SILENCE_DB = -100
const METER_MIN_DB = -70

/** RMS level of float samples (-1..1) in dBFS; silence and empty input give -100. */
export function samplesToDb(samples) {
  if (!samples.length) return SILENCE_DB
  let sum = 0
  for (const x of samples) sum += x * x
  const rms = Math.sqrt(sum / samples.length)
  return rms < 1e-5 ? SILENCE_DB : 20 * Math.log10(rms)
}

/** The words to read aloud: the choice text without bracketed stage directions. */
export function spokenLine(text) {
  return text.replace(/[（(][^）)]*[）)]/g, '').replace(/\s+/g, ' ').trim()
}

/** Position of a level on the on-screen meter, 0..1. */
export function dbToFraction(db) {
  return Math.max(0, Math.min(1, (db - METER_MIN_DB) / -METER_MIN_DB))
}

/**
 * Feed one level reading at a time (`feed(db, nowMs)`).
 * phase: calibrating -> listening -> loud (done) | timeout (done)
 * status: calibrating | silent | quiet | ok | timeout
 */
export function createDetector() {
  let startMs = null
  let listenStartMs = null
  let floorDb = null
  let loudSinceMs = null
  let finished = null
  const calibration = []
  let recent = []

  const result = (phase, status) => ({
    phase,
    status,
    floorDb,
    speakDb: floorDb === null ? null : Math.max(floorDb + SPEAK_MARGIN_DB, MIN_SPEAK_DB),
    loudDb: floorDb === null ? null : Math.max(floorDb + LOUD_MARGIN_DB, MIN_LOUD_DB),
  })

  return {
    feed(db, nowMs) {
      if (finished) return result(finished.phase, finished.status)
      if (startMs === null) startMs = nowMs

      if (floorDb === null) {
        if (nowMs - startMs < CALIBRATION_MS) {
          calibration.push(db)
          return result('calibrating', 'calibrating')
        }
        floorDb = calibration.length ? calibration.reduce((a, b) => a + b, 0) / calibration.length : -60
        listenStartMs = nowMs
      }

      recent = recent.filter(r => r.t > nowMs - WINDOW_MS)
      recent.push({ t: nowMs, db })
      const peak = Math.max(...recent.map(r => r.db))
      const { speakDb, loudDb } = result('listening', '')

      if (peak >= loudDb) {
        if (loudSinceMs === null) loudSinceMs = nowMs
        if (nowMs - loudSinceMs >= HOLD_MS) {
          finished = { phase: 'loud', status: 'ok' }
          return result('loud', 'ok')
        }
      } else {
        loudSinceMs = null
      }

      if (nowMs - listenStartMs >= TIMEOUT_MS) {
        finished = { phase: 'timeout', status: 'timeout' }
        return result('timeout', 'timeout')
      }
      return result('listening', peak >= speakDb ? (peak >= loudDb ? 'ok' : 'quiet') : 'silent')
    },
  }
}
