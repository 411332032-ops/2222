import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { validateScenario } from '../js/validate.js'

const readText = file => fs.readFileSync(file, 'utf8').replace(/^﻿/, '')

function listFiles(dir, ext) {
  if (!fs.existsSync(dir)) return []
  return fs.readdirSync(dir).filter(f => f.endsWith(ext)).sort()
}

export function buildManifest(rootDir) {
  const errors = []
  const sop = listFiles(path.join(rootDir, 'content/sop'), '.md').map(file => {
    const id = file.slice(0, -'.md'.length)
    const text = readText(path.join(rootDir, 'content/sop', file))
    const heading = text.match(/^#\s+(.+)$/m)
    // a line starting with 【草稿】 marks the SOP as awaiting the store manager's confirmation
    const draft = /^【草稿】/m.test(text)
    return { id, file: `content/sop/${file}`, title: heading ? heading[1].trim() : id, draft }
  })
  const sopIds = sop.map(s => s.id)

  const scenarios = []
  for (const file of listFiles(path.join(rootDir, 'content/scenarios'), '.json')) {
    let data
    try {
      data = JSON.parse(readText(path.join(rootDir, 'content/scenarios', file)))
    } catch (e) {
      errors.push(`${file}: JSON 格式錯誤（${e.message}）`)
      continue
    }
    const problems = validateScenario(data, sopIds)
    if (data?.id !== file.slice(0, -'.json'.length)) problems.push(`id「${data?.id}」與檔名不一致`)
    if (problems.length) {
      errors.push(...problems.map(p => `${file}: ${p}`))
      continue
    }
    scenarios.push({
      id: data.id,
      file: `content/scenarios/${file}`,
      type: data.type === 'ai-chat' ? 'ai-chat' : 'script',
      title: data.title,
      icon: data.icon,
      tag: data.tag,
    })
  }
  return { manifest: { scenarios, sop }, errors }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const { manifest, errors } = buildManifest(root)
  if (errors.length) {
    console.error(errors.join('\n'))
    process.exit(1)
  }
  fs.mkdirSync(path.join(root, 'content'), { recursive: true })
  fs.writeFileSync(path.join(root, 'content/manifest.json'), JSON.stringify(manifest, null, 2))
  console.log(`manifest: ${manifest.scenarios.length} scenarios, ${manifest.sop.length} sop`)
}
