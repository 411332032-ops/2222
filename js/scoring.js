import { verdict } from './engine.js'

/** 0..3 stars for a 0..100 score; maxStars lowers the ceiling (self-rated games). */
export function starsFromScore(score, maxStars = 3) {
  const stars = score >= 85 ? 3 : score >= 60 ? 2 : score >= 30 ? 1 : 0
  return Math.min(stars, maxStars)
}

/** Same three wordings as the option scenarios, chosen from a single 0..100 score. */
export function verdictFromScore(score) {
  return verdict({ satisfaction: score, professional: score, friendly: score })
}

/** Experience points: the dimension values added up, as on the option-scenario result page. */
export function experience(dimensions) {
  return dimensions.reduce((sum, d) => sum + d.value, 0)
}
