const KEY_PREFIX = 'rpg-best-stars:'

function resolve(storage) {
  try {
    return storage ?? globalThis.localStorage ?? null
  } catch {
    return null
  }
}

export function getBestStars(id, storage) {
  try {
    const value = Number(resolve(storage)?.getItem(KEY_PREFIX + id))
    return Number.isInteger(value) && value >= 0 && value <= 3 ? value : 0
  } catch {
    return 0
  }
}

export function saveBestStars(id, stars, storage) {
  try {
    if (stars > getBestStars(id, storage)) resolve(storage)?.setItem(KEY_PREFIX + id, String(stars))
  } catch {
    // storage unavailable: progress is simply not remembered
  }
}
