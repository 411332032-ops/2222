import { validateScenario } from './validate.js'

const MANIFEST_URL = 'content/manifest.json'

async function fetchText(fetchFn, url) {
  const res = await fetchFn(url)
  if (!res.ok) throw new Error(`${url} 載入失敗（${res.status}）`)
  return (await res.text()).replace(/^﻿/, '')
}

async function loadManifest(fetchFn) {
  try {
    const manifest = JSON.parse(await fetchText(fetchFn, MANIFEST_URL))
    if (!Array.isArray(manifest?.scenarios) || !Array.isArray(manifest?.sop)) throw new Error('bad shape')
    return manifest
  } catch {
    throw new Error('manifest-unavailable')
  }
}

async function loadItem(meta, sopIds, fetchFn) {
  if (meta.type === 'ai-chat') return { meta, scenario: null, error: null }
  try {
    const scenario = JSON.parse(await fetchText(fetchFn, meta.file))
    const problems = validateScenario(scenario, sopIds)
    if (problems.length) return { meta, scenario: null, error: problems.join('；') }
    return { meta, scenario, error: null }
  } catch (e) {
    return { meta, scenario: null, error: e.message }
  }
}

export async function loadCatalog(fetchFn = fetch) {
  const manifest = await loadManifest(fetchFn)
  const sopIds = manifest.sop.map(s => s.id)
  const items = await Promise.all(manifest.scenarios.map(meta => loadItem(meta, sopIds, fetchFn)))
  return { items, sop: manifest.sop }
}

export function loadSop(entry, fetchFn = fetch) {
  return fetchText(fetchFn, entry.file)
}
