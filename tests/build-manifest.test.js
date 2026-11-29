import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { buildManifest } from '../scripts/build-manifest.mjs'

const scenario = (id, extra = {}) => ({
  id, title: '過敏原與成分突擊', icon: '🥜', tag: '不熟過敏原',
  customer: { name: '王小姐', mood: 'worried' },
  start: 'n1',
  nodes: { n1: { customer: 'Q', choices: [{ text: 'a', mood: 'happy', next: null, ...extra }] } },
})

function makeRoot(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'manifest-'))
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(root, rel)
    fs.mkdirSync(path.dirname(full), { recursive: true })
    fs.writeFileSync(full, content)
  }
  return root
}

const json = o => JSON.stringify(o)
const sop = '# 過敏原確認 SOP\n- 先確認\n'

test('valid content produces a sorted manifest with titles', () => {
  const root = makeRoot({
    'content/scenarios/b-allergen.json': json(scenario('b-allergen', { sop: 'allergen-check' })),
    'content/scenarios/a-serving.json': json(scenario('a-serving')),
    'content/sop/allergen-check.md': sop,
    'content/sop/no-heading.md': 'just text',
  })
  const { manifest, errors } = buildManifest(root)
  assert.deepEqual(errors, [])
  assert.deepEqual(manifest.scenarios.map(s => s.id), ['a-serving', 'b-allergen'])
  assert.deepEqual(manifest.scenarios[0], {
    id: 'a-serving', file: 'content/scenarios/a-serving.json', type: 'script',
    title: '過敏原與成分突擊', icon: '🥜', tag: '不熟過敏原',
  })
  assert.equal(manifest.sop.find(s => s.id === 'allergen-check').title, '過敏原確認 SOP')
  assert.equal(manifest.sop.find(s => s.id === 'no-heading').title, 'no-heading')
  assert.equal(manifest.sop[0].file, 'content/sop/allergen-check.md')
})

test('ai-chat scenarios are listed with type ai-chat', () => {
  const root = makeRoot({
    'content/scenarios/e-ai.json': json({ id: 'e-ai', title: 'AI', icon: '🤖', tag: 't', type: 'ai-chat' }),
  })
  const { manifest, errors } = buildManifest(root)
  assert.deepEqual(errors, [])
  assert.equal(manifest.scenarios[0].type, 'ai-chat')
})

test('broken JSON is reported with the file name', () => {
  const root = makeRoot({ 'content/scenarios/bad.json': '{ nope' })
  assert.ok(buildManifest(root).errors.some(e => e.includes('bad.json')))
})

test('a UTF-8 BOM does not break parsing', () => {
  const root = makeRoot({ 'content/scenarios/a-serving.json': '﻿' + json(scenario('a-serving')) })
  assert.deepEqual(buildManifest(root).errors, [])
})

test('id must match the file name', () => {
  const root = makeRoot({ 'content/scenarios/a-serving.json': json(scenario('other')) })
  assert.ok(buildManifest(root).errors.some(e => e.includes('與檔名不一致')))
})

test('dangling sop reference names the scenario file', () => {
  const root = makeRoot({ 'content/scenarios/b-allergen.json': json(scenario('b-allergen', { sop: 'missing' })) })
  assert.ok(buildManifest(root).errors.some(e => e.startsWith('b-allergen.json') && e.includes('missing')))
})

test('dialogue cycles fail the build', () => {
  const cyc = scenario('c-loop')
  cyc.nodes.n1.choices[0].next = 'n1'
  const root = makeRoot({ 'content/scenarios/c-loop.json': json(cyc) })
  assert.ok(buildManifest(root).errors.some(e => e.includes('迴圈')))
})

test('missing or empty content folders yield an empty manifest', () => {
  assert.deepEqual(buildManifest(makeRoot({})).manifest, { scenarios: [], sop: [] })
  assert.deepEqual(buildManifest(makeRoot({ 'content/scenarios/.gitkeep': '' })).manifest, { scenarios: [], sop: [] })
})

test('sop files with a 【草稿】 line are flagged draft in the manifest', () => {
  const root = makeRoot({
    'content/sop/draft-one.md': '# 草稿 SOP\n\n【草稿】待店長確認。\n\n- 要點\n',
    'content/sop/final-one.md': '# 定稿 SOP\n\n- 要點\n',
    'content/sop/mentions.md': '# 提到草稿\n\n這份文件提到【草稿】兩個字但不是開頭\n',
  })
  const { manifest, errors } = buildManifest(root)
  assert.deepEqual(errors, [])
  const byId = Object.fromEntries(manifest.sop.map(s => [s.id, s]))
  assert.equal(byId['draft-one'].draft, true)
  assert.equal(byId['final-one'].draft, false)
  assert.equal(byId['mentions'].draft, false)
})

test('an unsupported level type fails the build and names the file and the type', () => {
  const bogus = { ...scenario('x-bogus'), type: 'bogus' }
  const root = makeRoot({ 'content/scenarios/x-bogus.json': json(bogus) })
  const { errors } = buildManifest(root)
  assert.ok(errors.some(e => e.startsWith('x-bogus.json') && e.includes('bogus')))
})
