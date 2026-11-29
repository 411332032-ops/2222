import { MOODS } from './moods.js'

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v)
const DIMENSIONS = ['satisfaction', 'professional', 'friendly']
const isText = v => typeof v === 'string' && v.length > 0

/**
 * Returns a list of human-readable problems; an empty list means the scenario is valid.
 * Never throws, whatever the input.
 */
export function validateScenario(scenario, sopIds) {
  if (!isObject(scenario)) return ['情境必須是物件']
  const errors = []

  for (const key of ['id', 'title', 'icon', 'tag']) {
    if (!isText(scenario[key])) errors.push(`缺少或無效的欄位 ${key}`)
  }
  if (scenario.type === 'ai-chat') return errors

  if (!isObject(scenario.customer) || !isText(scenario.customer.name)) {
    errors.push('缺少或無效的欄位 customer.name')
  }
  if (!isObject(scenario.customer) || !MOODS.includes(scenario.customer.mood)) {
    errors.push(`customer.mood 必須是 ${MOODS.join('、')} 之一`)
  }
  if (!isObject(scenario.nodes) || Object.keys(scenario.nodes).length === 0) {
    errors.push('缺少或無效的欄位 nodes')
    return errors
  }
  if (!Object.hasOwn(scenario.nodes, scenario.start)) {
    errors.push(`start 指向不存在的節點 ${scenario.start}`)
  }

  for (const [nodeId, node] of Object.entries(scenario.nodes)) {
    errors.push(...validateNode(nodeId, node, scenario.nodes, sopIds ?? []))
  }
  if (!errors.length) errors.push(...findCycles(scenario))
  return errors
}

function validateNode(nodeId, node, nodes, sopIds) {
  const errors = []
  const where = `節點 ${nodeId}`
  if (!isObject(node)) return [`${where} 必須是物件`]
  if (!isText(node.customer)) errors.push(`${where} 缺少 customer 台詞`)
  if (!Array.isArray(node.choices) || node.choices.length === 0) {
    errors.push(`${where} 沒有選項`)
    return errors
  }
  node.choices.forEach((choice, i) => {
    const at = `${where} 選項 ${i}`
    if (!isObject(choice)) return errors.push(`${at} 必須是物件`)
    if (!isText(choice.text)) errors.push(`${at} 缺少 text`)
    if (choice.speak !== undefined && typeof choice.speak !== 'boolean') errors.push(`${at} 的 speak 必須是 true 或 false`)
    if (!MOODS.includes(choice.mood)) errors.push(`${at} 的 mood 必須是 ${MOODS.join('、')} 之一`)
    if (choice.next !== null && !Object.hasOwn(nodes, choice.next)) {
      errors.push(`${at} 的 next 指向不存在的節點 ${choice.next}`)
    }
    if (choice.sop !== undefined && !sopIds.includes(choice.sop)) {
      errors.push(`${at} 的 sop 指向不存在的 SOP ${choice.sop}`)
    }
    if (choice.effect !== undefined) {
      if (!isObject(choice.effect)) return errors.push(`${at} 的 effect 必須是物件`)
      for (const [dim, value] of Object.entries(choice.effect)) {
        if (!DIMENSIONS.includes(dim)) errors.push(`${at} 的 effect.${dim} 不是有效維度`)
        else if (!Number.isInteger(value)) errors.push(`${at} 的 effect.${dim} 必須是整數`)
      }
    }
  })
  return errors
}

function findCycles(scenario) {
  const { nodes, start } = scenario
  const onStack = new Set()
  const done = new Set()
  let cyclic = false
  const visit = id => {
    if (onStack.has(id)) { cyclic = true; return }
    if (done.has(id) || cyclic) return
    onStack.add(id)
    for (const choice of nodes[id].choices) {
      if (choice.next !== null) visit(choice.next)
    }
    onStack.delete(id)
    done.add(id)
  }
  visit(start)
  return cyclic ? ['對話樹含有迴圈，玩家可能無法結束']: []
}
