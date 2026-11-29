import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildManifest } from '../scripts/build-manifest.mjs'
import { createSession, choose, starRating } from '../js/engine.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const { manifest, errors } = buildManifest(root)
const load = entry => JSON.parse(fs.readFileSync(path.join(root, entry.file), 'utf8'))

// every complete play-through as { choiceIndexes, session }
function allPlaythroughs(scenario) {
  const out = []
  const walk = (session, path) => {
    if (session.finished) return out.push({ path, session })
    scenario.nodes[session.nodeId].choices.forEach((_, i) => walk(choose(session, scenario, i), [...path, i]))
  }
  walk(createSession(scenario), [])
  return out
}

test('real content builds without errors', () => {
  assert.deepEqual(errors, [])
})

test('all eight scenarios exist', () => {
  assert.deepEqual(manifest.scenarios.map(s => s.id), ['a-serving', 'b-allergen', 'c-spice', 'd-complaint', 'e-wrong-order', 'f-quality', 'g-billing', 'h-crowd'])
  assert.ok(manifest.scenarios.every(s => s.type === 'script'))
})

for (const entry of manifest.scenarios) {
  test(`${entry.id}: shape of the dialogue tree`, () => {
    const scenario = load(entry)
    for (const [id, node] of Object.entries(scenario.nodes)) {
      assert.ok(node.choices.length >= 3 && node.choices.length <= 4, `${id} has ${node.choices.length} choices`)
    }
    const depths = allPlaythroughs(scenario).map(p => p.path.length)
    assert.ok(Math.max(...depths) >= 3 && Math.max(...depths) <= 4, `longest path ${Math.max(...depths)}`)
    assert.ok(Object.values(scenario.nodes).some(n => n.choices.some(c => c.sop)), 'at least one SOP hint')
  })

  test(`${entry.id}: best path earns 3 stars, worst path earns 0`, () => {
    const stars = allPlaythroughs(load(entry)).map(p => starRating(p.session))
    assert.equal(Math.max(...stars), 3)
    assert.equal(Math.min(...stars), 0)
  })
}

for (const entry of manifest.scenarios) {
  test(`${entry.id}: volume practice only on the first round`, () => {
    const scenario = load(entry)
    for (const [id, node] of Object.entries(scenario.nodes)) {
      if (id === scenario.start) {
        // marking only some lines would reveal which answers are the good ones
        for (const c of node.choices) assert.equal(c.speak === true, !c.text.startsWith('（'), c.text)
      } else {
        for (const c of node.choices) assert.equal(c.speak, undefined, `${id}: ${c.text}`)
      }
    }
    assert.ok(scenario.nodes[scenario.start].choices.some(c => c.speak === true))
  })
}

// every scenario is exactly four rounds of four choices, and every
// node offers a tempting answer that pleases the customer now but breaks the SOP (e.g. promising
// a refund), so the choice is not just "polite vs rude"
for (const id of ['a-serving', 'b-allergen', 'c-spice', 'd-complaint', 'e-wrong-order', 'f-quality', 'g-billing', 'h-crowd']) {
  test(`${id}: four choices per node, four rounds, a tempting wrong answer in every node`, () => {
    const scenario = load(manifest.scenarios.find(s => s.id === id))
    for (const [nodeId, node] of Object.entries(scenario.nodes)) {
      assert.equal(node.choices.length, 4, `${nodeId} choices`)
      assert.ok(
        node.choices.some(c => c.effect.satisfaction > 0 && c.effect.professional < 0),
        `${nodeId} needs a pleasing-but-wrong choice`,
      )
    }
    const depths = new Set(allPlaythroughs(scenario).map(p => p.path.length))
    assert.deepEqual([...depths], [4])
  })
}
