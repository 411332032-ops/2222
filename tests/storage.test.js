import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getBestStars, saveBestStars } from '../js/storage.js'

const memory = () => {
  const data = new Map()
  return { getItem: k => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)) }
}
const throwing = {
  getItem() { throw new Error('blocked') },
  setItem() { throw new Error('blocked') },
}

test('no record means zero stars', () => {
  assert.equal(getBestStars('a', memory()), 0)
})

test('only the highest star count is kept', () => {
  const mem = memory()
  saveBestStars('a', 2, mem)
  saveBestStars('a', 1, mem)
  assert.equal(getBestStars('a', mem), 2)
  saveBestStars('a', 3, mem)
  assert.equal(getBestStars('a', mem), 3)
  assert.equal(getBestStars('b', mem), 0)
})

test('garbage stored values count as zero', () => {
  const mem = memory()
  mem.setItem('rpg-best-stars:a', 'lots')
  assert.equal(getBestStars('a', mem), 0)
})

test('a blocked storage never throws', () => {
  assert.equal(getBestStars('a', throwing), 0)
  assert.doesNotThrow(() => saveBestStars('a', 3, throwing))
})

test('environments without localStorage behave as empty', () => {
  assert.equal(getBestStars('a'), 0)
  assert.doesNotThrow(() => saveBestStars('a', 1))
})
