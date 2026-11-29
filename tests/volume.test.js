import { test } from 'node:test'
import assert from 'node:assert/strict'
import { samplesToDb, dbToFraction, createDetector, spokenLine, HOLD_MS, TIMEOUT_MS, CALIBRATION_MS } from '../js/volume.js'

const STEP = 50

// feed `db` once per STEP for `ms`, starting at `from`; returns [lastResult, endTime]
function run(detector, from, ms, db) {
  let last
  let t = from
  for (; t < from + ms; t += STEP) last = detector.feed(db, t)
  return [last, t]
}

function calibrated(floorDb) {
  const d = createDetector()
  const [, t] = run(d, 0, 1200, floorDb)
  return [d, t]
}

test('samplesToDb is RMS in dBFS and floors silence', () => {
  assert.ok(Math.abs(samplesToDb([1, -1, 1, -1])) < 0.001)
  assert.ok(Math.abs(samplesToDb([0.1, -0.1, 0.1, -0.1]) - -20) < 0.001)
  assert.equal(samplesToDb([0, 0, 0]), -100)
  assert.equal(samplesToDb([]), -100)
})

test('dbToFraction maps -70..0 dB onto 0..1 and clamps', () => {
  assert.equal(dbToFraction(-100), 0)
  assert.equal(dbToFraction(5), 1)
  assert.ok(Math.abs(dbToFraction(-35) - 0.5) < 0.001)
})

test('the first second is spent calibrating', () => {
  const d = createDetector()
  const [res] = run(d, 0, 900, -60)
  assert.equal(res.phase, 'calibrating')
  assert.equal(res.status, 'calibrating')
})

test('after calibration silence reports silent and the measured floor', () => {
  const [d, t] = calibrated(-60)
  const res = d.feed(-60, t)
  assert.equal(res.phase, 'listening')
  assert.equal(res.status, 'silent')
  assert.ok(Math.abs(res.floorDb - -60) < 1)
})

test('speaking above the floor but under the loud threshold is quiet and never completes', () => {
  const [d, t] = calibrated(-60)
  const [res] = run(d, t, 3000, -48)
  assert.equal(res.status, 'quiet')
  assert.equal(res.phase, 'listening')
})

test('sustained loud speech completes, but not before HOLD_MS', () => {
  const [d, t] = calibrated(-60)
  const [early] = run(d, t, HOLD_MS - 2 * STEP, -30)
  assert.equal(early.phase, 'listening')
  const [res] = run(d, t + HOLD_MS - 2 * STEP, 4 * STEP, -30)
  assert.equal(res.phase, 'loud')
  assert.equal(res.status, 'ok')
})

test('a short burst does not complete', () => {
  const [d, t] = calibrated(-60)
  const [, t2] = run(d, t, 200, -30)
  const [res] = run(d, t2, 1000, -60)
  assert.equal(res.phase, 'listening')
})

test('gaps between words do not reset the hold', () => {
  const [d, t] = calibrated(-60)
  let res
  let now = t
  for (let i = 0; i < 20; i++) {
    res = d.feed(i % 2 === 0 ? -30 : -60, now)
    now += STEP
  }
  assert.equal(res.phase, 'loud')
})

test('a noisy room raises the bar: speech barely above the noise is only quiet', () => {
  const [d, t] = calibrated(-35)
  const [quiet] = run(d, t, 2000, -25)
  assert.equal(quiet.status, 'quiet')
  const [d2, t2] = calibrated(-35)
  const [loud] = run(d2, t2, 1000, -15)
  assert.equal(loud.phase, 'loud')
})

test('a very quiet room still needs an absolute minimum level', () => {
  const [d, t] = calibrated(-90)
  const [res] = run(d, t, 2000, -45)
  assert.equal(res.status, 'quiet')
  assert.equal(res.phase, 'listening')
})

test('times out after TIMEOUT_MS of listening without completing', () => {
  const [d, t] = calibrated(-60)
  const deadline = CALIBRATION_MS + TIMEOUT_MS
  const [before, t2] = run(d, t, deadline - 2 * STEP - t, -60)
  assert.equal(before.phase, 'listening')
  const [after] = run(d, t2, 5 * STEP, -60)
  assert.equal(after.phase, 'timeout')
})

test('once finished the phase stays finished', () => {
  const [d, t] = calibrated(-60)
  const [done, t2] = run(d, t, 1000, -30)
  assert.equal(done.phase, 'loud')
  assert.equal(d.feed(-90, t2).phase, 'loud')
})

test('spokenLine drops bracketed stage directions and keeps what is said', () => {
  assert.equal(spokenLine('好的。（轉身離開）'), '好的。')
  assert.equal(spokenLine('（小聲快速）呃……這是……燉菜。'), '呃……這是……燉菜。')
  assert.equal(spokenLine('（沒有回應，轉身離開）'), '')
  assert.equal(spokenLine('（沉默地站著）'), '')
  assert.equal(spokenLine('您好，這是燉菜。'), '您好，這是燉菜。')
  assert.equal(spokenLine('  Hello (waves) there '), 'Hello there')
})
