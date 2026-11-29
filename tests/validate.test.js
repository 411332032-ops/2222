import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateScenario } from '../js/validate.js'

const SOP = ['allergen-check']

function valid() {
  return {
    id: 'b-allergen',
    title: '過敏原與成分突擊',
    icon: '🥜',
    tag: '不熟過敏原',
    customer: { name: '王小姐', mood: 'worried' },
    start: 'n1',
    nodes: {
      n1: {
        customer: '請問這道菜有花生嗎？我會過敏。',
        choices: [
          { text: '應該沒有吧……', effect: { satisfaction: -20, professional: -10, friendly: 0 }, mood: 'angry', next: 'n2', sop: 'allergen-check' },
          { text: '我先確認成分，請稍等。', effect: { satisfaction: 15, professional: 10, friendly: 5 }, mood: 'happy', next: 'n2' },
        ],
      },
      n2: {
        customer: '好的，謝謝。',
        choices: [
          { text: '不客氣', effect: { satisfaction: 5 }, mood: 'happy', next: null },
          { text: '嗯', effect: { satisfaction: -5 }, mood: 'neutral', next: null },
        ],
      },
    },
  }
}

function errs(mutate) {
  const m = valid()
  mutate(m)
  return validateScenario(m, SOP)
}

test('accepts a valid scenario', () => {
  assert.deepEqual(validateScenario(valid(), SOP), [])
})

test('reports missing required field by name', () => {
  assert.ok(errs(m => delete m.title).some(e => e.includes('title')))
})

test('rejects unknown mood', () => {
  assert.ok(errs(m => (m.customer.mood = 'sleepy')).length)
  assert.ok(errs(m => (m.nodes.n1.choices[0].mood = 'sleepy')).length)
})

test('rejects next pointing to missing node', () => {
  assert.ok(errs(m => (m.nodes.n1.choices[0].next = 'zzz')).some(e => e.includes('zzz')))
})

test('rejects sop pointing to missing file id', () => {
  assert.ok(errs(m => (m.nodes.n1.choices[0].sop = 'nope')).some(e => e.includes('nope')))
})

test('rejects non-integer effect', () => {
  assert.ok(errs(m => (m.nodes.n1.choices[0].effect.satisfaction = 1.5)).length)
})

test('rejects node without choices', () => {
  assert.ok(errs(m => (m.nodes.n1.choices = [])).length)
})

test('rejects dialogue cycles', () => {
  assert.ok(errs(m => (m.nodes.n2.choices[0].next = 'n1')).some(e => e.includes('迴圈')))
})

test('rejects start pointing to missing node', () => {
  assert.ok(errs(m => (m.start = 'zzz')).length)
})

test('ai-chat scenarios only need outer fields', () => {
  const ai = { id: 'x', title: 't', icon: '🤖', tag: 'g', type: 'ai-chat' }
  assert.deepEqual(validateScenario(ai, []), [])
})

test('non-object input returns errors instead of throwing', () => {
  assert.ok(validateScenario(null, []).length)
  assert.ok(validateScenario('x', []).length)
  assert.ok(validateScenario([], []).length)
})

test('rejects unknown effect dimension (typo)', () => {
  assert.ok(errs(m => (m.nodes.n1.choices[0].effect.satsifaction = 5)).some(e => e.includes('satsifaction')))
})

test('speak must be a boolean when present', () => {
  assert.deepEqual(errs(m => (m.nodes.n1.choices[1].speak = true)), [])
  assert.ok(errs(m => (m.nodes.n1.choices[1].speak = 'yes')).some(e => e.includes('speak')))
  assert.ok(errs(m => (m.nodes.n1.choices[1].speak = 1)).some(e => e.includes('speak')))
})
