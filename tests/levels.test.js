import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateLevel, levelType, levelUrl, GAME_TYPES } from '../js/levels.js'

const SOP = ['allergen-check']

const validScript = () => ({
  id: 'b-allergen', title: '過敏原', icon: '🥜', tag: '過敏',
  customer: { name: '王小姐', mood: 'worried' },
  start: 'n1',
  nodes: { n1: { customer: 'Q', choices: [{ text: 'a', mood: 'happy', next: null, sop: 'allergen-check' }] } },
})

test('an option scenario without a type is validated as a script', () => {
  assert.deepEqual(validateLevel(validScript(), SOP), [])
  assert.deepEqual(validateLevel({ ...validScript(), type: 'script' }, SOP), [])
  const broken = validScript()
  delete broken.nodes
  assert.ok(validateLevel(broken, SOP).length)
})

test('ai-chat levels only need the outer fields', () => {
  assert.deepEqual(validateLevel({ id: 'x', title: 't', icon: 'i', tag: 'g', type: 'ai-chat' }, []), [])
})

test('unknown and misspelled types are reported by name', () => {
  assert.ok(validateLevel({ ...validScript(), type: 'Rush' }, []).some(e => e.includes('Rush')))
  assert.ok(validateLevel({ ...validScript(), type: 'bogus' }, []).some(e => e.includes('不支援') && e.includes('bogus')))
})

test('non-object input returns errors instead of throwing', () => {
  assert.ok(validateLevel(null, []).length)
  assert.ok(validateLevel('x', []).length)
})

test('levelType defaults to script', () => {
  assert.equal(levelType({}), 'script')
  assert.equal(levelType({ type: 'memory' }), 'memory')
})

test('levelUrl sends option scenarios to play.html and game types to game.html', () => {
  assert.equal(levelUrl({ id: 'a-serving' }), 'play.html?id=a-serving')
  assert.equal(levelUrl({ id: 'a-serving', type: 'script' }), 'play.html?id=a-serving')
  assert.equal(levelUrl({ id: 'e-ai', type: 'ai-chat' }), 'play.html?id=e-ai')
  assert.equal(levelUrl({ id: 'j-menu-memory', type: 'memory' }), 'game.html?id=j-menu-memory')
  assert.equal(levelUrl({ id: 'a b', type: 'rush' }), 'game.html?id=a%20b')
})

test('GAME_TYPES lists exactly the playable game types', () => {
  assert.deepEqual([...GAME_TYPES], ['rush', 'memory', 'speech'])
})
