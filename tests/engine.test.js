import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSession, getNode, choose, replay, starRating, verdict } from '../js/engine.js'

const sc = {
  id: 't', title: 't', icon: 't', tag: 't',
  customer: { name: '王小姐', mood: 'worried' },
  start: 'n1',
  nodes: {
    n1: {
      customer: 'Q1',
      choices: [
        { text: 'bad', effect: { satisfaction: -20, professional: -10 }, mood: 'angry', next: 'n2' },
        { text: 'good', effect: { satisfaction: 15, professional: 10, friendly: 5 }, mood: 'happy', next: 'n3' },
      ],
    },
    n2: { customer: 'Q2', choices: [{ text: 'x', mood: 'neutral', next: null }] },
    n3: { customer: 'Q3', choices: [{ text: 'y', effect: { satisfaction: 5 }, mood: 'happy', next: null }] },
  },
}

const single = delta => ({
  ...sc,
  nodes: { n1: { customer: 'Q', choices: [{ text: 'z', effect: { satisfaction: delta }, mood: 'happy', next: null }] } },
})

const withSat = satisfaction => ({ scores: { satisfaction, professional: 50, friendly: 50 } })

test('createSession starts every score at 50 with the customer mood', () => {
  const s0 = createSession(sc)
  assert.deepEqual(s0.scores, { satisfaction: 50, professional: 50, friendly: 50 })
  assert.equal(s0.mood, 'worried')
  assert.equal(s0.nodeId, 'n1')
  assert.equal(s0.finished, false)
  assert.equal(getNode(s0, sc), sc.nodes.n1)
})

test('choose applies effect, mood, next node and history without mutating input', () => {
  const s0 = createSession(sc)
  const s1 = choose(s0, sc, 1)
  assert.deepEqual(s1.scores, { satisfaction: 65, professional: 60, friendly: 55 })
  assert.equal(s1.mood, 'happy')
  assert.equal(s1.nodeId, 'n3')
  assert.deepEqual(s1.history, [{ nodeId: 'n1', choiceIndex: 1 }])
  assert.equal(s0.history.length, 0)
  assert.equal(s0.scores.satisfaction, 50)
})

test('scores are clamped to 0..100', () => {
  assert.equal(choose(createSession(single(80)), single(80), 0).scores.satisfaction, 100)
  assert.equal(choose(createSession(single(-80)), single(-80), 0).scores.satisfaction, 0)
})

test('missing effect keys count as zero', () => {
  const s = choose(createSession(sc), sc, 0)
  assert.equal(s.scores.friendly, 50)
  const noEffect = choose(choose(createSession(sc), sc, 0), sc, 0)
  assert.deepEqual(noEffect.scores, { satisfaction: 30, professional: 40, friendly: 50 })
})

test('next null finishes the session', () => {
  const done = choose(choose(createSession(sc), sc, 1), sc, 0)
  assert.equal(done.finished, true)
  assert.equal(done.nodeId, null)
  assert.equal(getNode(done, sc), null)
})

test('choosing after finish or out of range throws', () => {
  const done = replay(sc, [1, 0])
  assert.throws(() => choose(done, sc, 0), Error)
  assert.throws(() => choose(createSession(sc), sc, 9), RangeError)
  assert.throws(() => choose(createSession(sc), sc, -1), RangeError)
  assert.throws(() => choose(createSession(sc), sc, 1.5), RangeError)
})

test('replay equals sequential choose and rejects bad input', () => {
  const sequential = choose(choose(createSession(sc), sc, 1), sc, 0)
  assert.deepEqual(replay(sc, [1, 0]), sequential)
  assert.throws(() => replay(sc, [9]), RangeError)
  assert.throws(() => replay(sc, [1, 0, 0]), Error)
})

test('starRating boundaries', () => {
  const stars = [[29, 0], [30, 1], [59, 1], [60, 2], [84, 2], [85, 3], [100, 3], [0, 0]]
  for (const [sat, expected] of stars) assert.equal(starRating(withSat(sat)), expected, `satisfaction ${sat}`)
})

test('verdict has three distinct bands split at average 80 and 50', () => {
  const avg = n => ({ satisfaction: n, professional: n, friendly: n })
  assert.equal(verdict(avg(80)), verdict(avg(100)))
  assert.equal(verdict(avg(50)), verdict(avg(79)))
  assert.equal(verdict(avg(0)), verdict(avg(49)))
  assert.notEqual(verdict(avg(80)), verdict(avg(79)))
  assert.notEqual(verdict(avg(50)), verdict(avg(49)))
})
