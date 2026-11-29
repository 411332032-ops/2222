import { test } from 'node:test'
import assert from 'node:assert/strict'
import { starsFromScore, verdictFromScore, experience } from '../js/scoring.js'
import { verdict } from '../js/engine.js'

test('starsFromScore uses the 85 / 60 / 30 thresholds', () => {
  for (const [score, expected] of [[29, 0], [30, 1], [59, 1], [60, 2], [84, 2], [85, 3], [100, 3], [0, 0]]) {
    assert.equal(starsFromScore(score), expected, `score ${score}`)
  }
})

test('starsFromScore caps at maxStars', () => {
  assert.equal(starsFromScore(100, 2), 2)
  assert.equal(starsFromScore(70, 2), 2)
  assert.equal(starsFromScore(40, 2), 1)
})

test('verdictFromScore shares the wording of the engine verdict', () => {
  assert.equal(verdictFromScore(80), verdict({ satisfaction: 80, professional: 80, friendly: 80 }))
  assert.equal(verdictFromScore(50), verdict({ satisfaction: 50, professional: 50, friendly: 50 }))
  assert.equal(verdictFromScore(0), verdict({ satisfaction: 0, professional: 0, friendly: 0 }))
  assert.notEqual(verdictFromScore(79), verdictFromScore(80))
  assert.notEqual(verdictFromScore(49), verdictFromScore(50))
})

test('experience sums the dimension values', () => {
  assert.equal(experience([{ label: 'a', value: 50 }, { label: 'b', value: 25 }]), 75)
  assert.equal(experience([]), 0)
})
