import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadCatalog, loadSop } from '../js/content.js'

const scenario = (id, extra = {}) => ({
  id, title: 't', icon: 'i', tag: 'g',
  customer: { name: 'n', mood: 'neutral' },
  start: 'n1',
  nodes: { n1: { customer: 'Q', choices: [{ text: 'a', mood: 'happy', next: null, ...extra }] } },
})

const meta = (id, type = 'script') => ({ id, file: `content/scenarios/${id}.json`, type, title: 't', icon: 'i', tag: 'g' })

// fake fetch: path -> body string, or a number for an HTTP error status
function fakeFetch(files) {
  return async path => {
    const body = files[path]
    if (body === undefined) return { ok: false, status: 404 }
    if (typeof body === 'number') return { ok: false, status: body }
    return { ok: true, status: 200, text: async () => body }
  }
}

const manifest = (scenarios, sop = [{ id: 'allergen-check', file: 'content/sop/allergen-check.md', title: 'T' }]) =>
  JSON.stringify({ scenarios, sop })

test('loads every scenario listed in the manifest', async () => {
  const fetchFn = fakeFetch({
    'content/manifest.json': manifest([meta('a'), meta('b')]),
    'content/scenarios/a.json': JSON.stringify(scenario('a')),
    'content/scenarios/b.json': '﻿' + JSON.stringify(scenario('b')),
  })
  const { items, sop } = await loadCatalog(fetchFn)
  assert.equal(items.length, 2)
  assert.equal(items[0].error, null)
  assert.equal(items[0].scenario.id, 'a')
  assert.equal(items[1].error, null)
  assert.equal(sop[0].id, 'allergen-check')
})

test('one broken scenario only affects its own item', async () => {
  const fetchFn = fakeFetch({
    'content/manifest.json': manifest([meta('ok'), meta('missing'), meta('bad'), meta('dangling')]),
    'content/scenarios/ok.json': JSON.stringify(scenario('ok')),
    'content/scenarios/bad.json': '{ nope',
    'content/scenarios/dangling.json': JSON.stringify(scenario('dangling', { next: 'zzz' })),
  })
  const { items } = await loadCatalog(fetchFn)
  assert.equal(items[0].error, null)
  assert.ok(items[1].error, '404 file')
  assert.ok(items[2].error, 'invalid JSON')
  assert.ok(items[3].error.includes('zzz'))
  assert.equal(items[3].scenario, null)
})

test('sop references are checked against the manifest sop list', async () => {
  const fetchFn = fakeFetch({
    'content/manifest.json': manifest([meta('a')]),
    'content/scenarios/a.json': JSON.stringify(scenario('a', { sop: 'not-listed' })),
  })
  assert.ok((await loadCatalog(fetchFn)).items[0].error.includes('not-listed'))
})

test('ai-chat entries are not fetched and carry no error', async () => {
  const fetchFn = fakeFetch({ 'content/manifest.json': manifest([meta('e-ai', 'ai-chat')]) })
  const { items } = await loadCatalog(fetchFn)
  assert.equal(items[0].scenario, null)
  assert.equal(items[0].error, null)
})

test('unavailable or malformed manifest throws manifest-unavailable', async () => {
  await assert.rejects(loadCatalog(() => Promise.reject(new Error('offline'))), /manifest-unavailable/)
  await assert.rejects(loadCatalog(fakeFetch({})), /manifest-unavailable/)
  await assert.rejects(loadCatalog(fakeFetch({ 'content/manifest.json': '<html>' })), /manifest-unavailable/)
  await assert.rejects(loadCatalog(fakeFetch({ 'content/manifest.json': '{"scenarios": 1}' })), /manifest-unavailable/)
})

test('loadSop returns the file text and throws on failure', async () => {
  const fetchFn = fakeFetch({ 'content/sop/x.md': '<b>hi</b>\n- a' })
  assert.equal(await loadSop({ file: 'content/sop/x.md' }, fetchFn), '<b>hi</b>\n- a')
  await assert.rejects(loadSop({ file: 'content/sop/none.md' }, fetchFn))
})

test('a level file with an unsupported type only breaks its own card', async () => {
  const fetchFn = fakeFetch({
    'content/manifest.json': manifest([meta('ok'), meta('weird')]),
    'content/scenarios/ok.json': JSON.stringify(scenario('ok')),
    'content/scenarios/weird.json': JSON.stringify({ ...scenario('weird'), type: 'bogus' }),
  })
  const { items } = await loadCatalog(fetchFn)
  assert.equal(items[0].error, null)
  assert.ok(items[1].error.includes('不支援'))
  assert.equal(items[1].scenario, null)
})
