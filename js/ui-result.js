import { loadCatalog, loadSop } from './content.js'
import { replay, starRating, verdict } from './engine.js'
import { getBestStars, saveBestStars } from './storage.js'

const root = document.getElementById('result')
const COUNT_UP_MS = 1200
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

const DIMENSION_LABELS = [
  ['satisfaction', '顧客滿意度'],
  ['professional', '專業度'],
  ['friendly', '親切度'],
]

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function link(href, className, text) {
  const a = el('a', className, text)
  a.href = href
  return a
}

function showNotice(message, playId) {
  const box = el('div', 'notice')
  box.append(el('p', null, message))
  if (playId) box.append(link(`play.html?id=${encodeURIComponent(playId)}`, 'btn', '去演練這關'), document.createTextNode(' '))
  box.append(link('index.html', 'btn btn--ghost', '回關卡地圖'))
  root.replaceChildren(box)
}

function parsePath(raw) {
  if (raw === null || raw === '') return []
  const parts = raw.split(',')
  return parts.every(p => /^\d+$/.test(p)) ? parts.map(Number) : null
}

function countUp(target, to) {
  if (reducedMotion || to === 0) {
    target.textContent = String(to)
    return
  }
  const t0 = performance.now()
  const tick = now => {
    const progress = Math.min(1, (now - t0) / COUNT_UP_MS)
    target.textContent = String(Math.round(to * progress))
    if (progress < 1) requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
  // rAF pauses in background tabs; make sure the final number always lands
  setTimeout(() => (target.textContent = String(to)), COUNT_UP_MS + 200)
}

function renderStars(stars) {
  const wrap = el('div', 'stars')
  wrap.setAttribute('role', 'img')
  wrap.setAttribute('aria-label', `${stars} 顆星`)
  for (let i = 0; i < 3; i++) {
    const star = el('span', `star pop-in${i < stars ? ' star--on' : ''}`, i < stars ? '★' : '☆')
    star.style.setProperty('--i', i)
    star.setAttribute('aria-hidden', 'true')
    wrap.append(star)
  }
  return wrap
}

function renderBars(scores) {
  const list = el('ul', 'bars')
  const fills = []
  for (const [key, label] of DIMENSION_LABELS) {
    const li = el('li')
    const head = el('div', 'bar__head')
    head.append(el('span', null, label), el('span', null, String(scores[key])))
    const track = el('div', 'bar__track')
    const fill = el('div', 'bar__fill')
    track.append(fill)
    li.append(head, track)
    list.append(li)
    fills.push([fill, scores[key]])
  }
  // set the widths on the next frame so the CSS transition animates from 0
  requestAnimationFrame(() => requestAnimationFrame(() => fills.forEach(([fill, value]) => (fill.style.width = `${value}%`))))
  return list
}

function renderReview(session, scenario, sopList) {
  const section = el('section', 'review')
  section.append(el('h2', null, '建議複習'))
  const misses = session.history
    .map(({ nodeId, choiceIndex }) => scenario.nodes[nodeId].choices[choiceIndex])
    // an answer can please the customer yet still break the SOP, so professional counts too
    .filter(choice => choice.sop && ((choice.effect?.satisfaction ?? 0) < 0 || (choice.effect?.professional ?? 0) < 0))

  if (!misses.length) {
    section.append(el('p', 'review__ok', '沒有需要特別複習的地方，做得很好！🎉'))
    return section
  }
  for (const choice of misses) {
    const entry = sopList.find(s => s.id === choice.sop)
    const item = el('div', 'review__item')
    item.append(el('p', 'review__pick', `你選了：${choice.text}`))
    if (entry) {
      const details = el('details')
      const summary = el('summary', null, `💡 複習：${entry.title}`)
      if (entry.draft) summary.append(' ', el('span', 'badge-draft', '待確認'))
      details.append(summary)
      const body = el('pre', 'review__body')
      const source = el('p', 'review__source', `出處：${entry.file}`)
      details.append(body, source)
      let loaded = false
      details.addEventListener('toggle', async () => {
        if (!details.open || loaded) return
        loaded = true
        try {
          body.textContent = await loadSop(entry)
        } catch {
          body.textContent = 'SOP 載入失敗。'
          loaded = false
        }
      })
      item.append(details)
    }
    section.append(item)
  }
  return section
}

async function start() {
  const params = new URLSearchParams(location.search)
  const id = params.get('id')
  const path = parsePath(params.get('path'))
  if (!id || path === null) return showNotice('這場演練尚未完成或網址有誤。')

  let catalog
  try {
    catalog = await loadCatalog()
  } catch {
    return showNotice('成績載入失敗，請檢查網路後再試一次。')
  }
  const index = catalog.items.findIndex(i => i.meta.id === id)
  const item = catalog.items[index]
  if (!item?.scenario) return showNotice('找不到這個情境。')

  let session
  try {
    session = replay(item.scenario, path)
  } catch {
    return showNotice('這場演練尚未完成或網址有誤。', id)
  }
  if (!session.finished) return showNotice('這場演練尚未完成或網址有誤。', id)

  const stars = starRating(session)
  const previousBest = getBestStars(id)
  saveBestStars(id, stars)
  document.title = `${item.scenario.title} 結算 - 外場新人 RPG 訓練場`

  const report = el('section', 'report')
  report.append(el('h1', null, `${item.scenario.icon} ${item.scenario.title}`))
  report.append(el('p', 'report__sub', stars > previousBest ? '新紀錄！' : '演練完成'))
  report.append(renderStars(stars))

  const total = Object.values(session.scores).reduce((sum, n) => sum + n, 0)
  const xp = el('p', 'xp')
  const xpNumber = el('strong', null, '0')
  xp.append('獲得經驗值 ', xpNumber, ' EXP')
  report.append(xp)
  countUp(xpNumber, total)

  report.append(renderBars(session.scores))
  report.append(el('p', 'verdict', verdict(session.scores)))
  report.append(renderReview(session, item.scenario, catalog.sop))

  const actions = el('div', 'actions')
  actions.append(link(`play.html?id=${encodeURIComponent(id)}`, 'btn', '重玩這關'))
  const next = catalog.items.slice(index + 1).find(i => i.scenario)
  if (next) actions.append(link(`play.html?id=${encodeURIComponent(next.meta.id)}`, 'btn', '下一關 →'))
  actions.append(link('index.html', 'btn btn--ghost', '回關卡地圖'))
  report.append(actions)

  root.replaceChildren(report)
}

start()
