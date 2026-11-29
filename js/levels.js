import { validateScenario } from './validate.js'

/** Level types that are played in game.html (option scenarios are played in play.html). */
export const GAME_TYPES = ['rush', 'memory', 'speech']

// type -> validate(level, sopIds); each game registers itself here when it is added
const VALIDATORS = {}

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v)
const isText = v => typeof v === 'string' && v.length > 0

/** A level without a type is an option scenario. */
export function levelType(entry) {
  return entry?.type ?? 'script'
}

/** Never throws; an empty list means the level is valid. */
export function validateLevel(level, sopIds) {
  if (!isObject(level)) return ['情境必須是物件']
  const type = levelType(level)
  if (type === 'script' || type === 'ai-chat') return validateScenario(level, sopIds)
  const validator = VALIDATORS[type]
  if (!validator) return [`不支援的關卡類型「${type}」`]
  const errors = []
  for (const key of ['id', 'title', 'icon', 'tag']) {
    if (!isText(level[key])) errors.push(`缺少或無效的欄位 ${key}`)
  }
  return [...errors, ...validator(level, sopIds)]
}

export function levelUrl(meta) {
  const page = GAME_TYPES.includes(levelType(meta)) ? 'game.html' : 'play.html'
  return `${page}?id=${encodeURIComponent(meta.id)}`
}
