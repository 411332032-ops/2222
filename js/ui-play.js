import { loadCatalog, loadSop } from './content.js'
import { createSession, getNode, choose } from './engine.js'
import { MOOD_EMOJI } from './moods.js'

const root = document.getElementById('play')
const LOW_SATISFACTION = 30
const TYPE_DELAY_MS = 35
const REACTION_PAUSE_MS = 700
const AUTO_RESULT_MS = 1400
const MOOD_LABELS = { happy: '開心', worried: '擔心', angry: '生氣', confused: '困惑', neutral: '平靜' }
const SKIP_KEYS = ['Enter', ' ', 'Escape']
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function showNotice(message, { retry } = {}) {
  const box = el('div', 'notice')
  box.setAttribute('role', 'alert')
  box.append(el('p', null, message))
  if (retry) {
    const button = el('button', 'btn', '重試')
    button.type = 'button'
    button.addEventListener('click', retry)
    box.append(button)
  }
  const back = el('a', 'btn btn--ghost', '回關卡地圖')
  back.href = 'index.html'
  box.append(document.createTextNode(' '), back)
  root.replaceChildren(box)
}

function typewrite(target, text) {
  const chars = Array.from(text)
  return new Promise(resolve => {
    if (reducedMotion || chars.length === 0) {
      target.textContent = text
      resolve()
      return
    }
    let shown = 0
    const finish = () => {
      clearInterval(timer)
      target.removeEventListener('click', finish)
      document.removeEventListener('keydown', onKey)
      target.textContent = text
      resolve()
    }
    const onKey = e => {
      if (!SKIP_KEYS.includes(e.key)) return
      e.preventDefault()
      finish()
    }
    document.addEventListener('keydown', onKey)
    const timer = setInterval(() => {
      shown += 1
      target.textContent = chars.slice(0, shown).join('')
      if (shown >= chars.length) finish()
    }, TYPE_DELAY_MS)
    target.addEventListener('click', finish)
  })
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, reducedMotion ? 0 : ms))

function buildStage(scenario) {
  const ui = {
    face: el('div', 'customer-face'),
    bubble: el('div', 'bubble bubble--idle', '客人正在等你回應……'),
    meter: el('div', 'meter'),
    fill: el('div', 'meter__fill'),
    value: el('span', null, '50'),
    line: el('p', 'line'),
    choices: el('ul', 'choices'),
    sop: el('details', 'sop'),
    sopBody: el('pre', 'sop__body'),
    sopSource: el('p', 'sop__source'),
    sopSummary: el('summary', null, '💡 SOP 錦囊'),
    finish: el('div', 'finish'),
    announce: el('div', 'visually-hidden'),
  }
  ui.face.setAttribute('aria-hidden', 'true')
  // the typewriter rewrites .line every few ms, so announce each turn once, in full
  ui.announce.setAttribute('role', 'status')
  ui.announce.setAttribute('aria-live', 'polite')

  const label = el('div', 'meter__label')
  label.append(el('span', null, '❤ 顧客滿意度'), ui.value)
  const track = el('div', 'meter__track')
  track.append(ui.fill)
  ui.meter.append(label, track)
  ui.meterTrack = track

  const visual = el('section', 'panel visual')
  visual.append(
    el('p', 'scene-title', `${scenario.icon} ${scenario.title}`),
    el('p', 'customer-name', scenario.customer.name),
    ui.face,
    ui.bubble,
    ui.meter,
  )

  ui.sop.hidden = true
  ui.sop.append(ui.sopSummary, ui.sopBody, ui.sopSource)
  const dialogue = el('section', 'panel dialogue')
  dialogue.append(ui.line, ui.choices, ui.sop, ui.finish, ui.announce)

  const stage = el('div', 'stage')
  stage.append(visual, dialogue)
  root.replaceChildren(stage)
  return ui
}

function render(ui, session) {
  ui.face.textContent = MOOD_EMOJI[session.mood]
  ui.face.className = `customer-face mood-${session.mood}`
  const { satisfaction } = session.scores
  ui.fill.style.width = `${satisfaction}%`
  ui.value.textContent = String(satisfaction)
  const low = satisfaction < LOW_SATISFACTION
  ui.meter.classList.toggle('meter--low', low)
  ui.meterTrack.classList.toggle('shake', low)
}

async function start() {
  const id = new URLSearchParams(location.search).get('id')
  if (!id) return showNotice('沒有指定情境，請從關卡地圖選一個。')

  let catalog
  try {
    catalog = await loadCatalog()
  } catch {
    return showNotice('情境載入失敗，請檢查網路後再試一次。', { retry: start })
  }
  const item = catalog.items.find(i => i.meta.id === id)
  if (!item) return showNotice('找不到這個情境。')
  if (item.error) return showNotice(`這個情境檔有問題：${item.error}`)
  if (!item.scenario) return showNotice('這個情境尚未開放。')

  play(item.scenario, catalog.sop)
}

function play(scenario, sopList) {
  document.title = `${scenario.title} - 外場新人 RPG 訓練場`
  const ui = buildStage(scenario)
  let session = createSession(scenario)
  render(ui, session)

  async function showSop(sopId, open) {
    const entry = sopList.find(s => s.id === sopId)
    if (!entry) return
    try {
      ui.sopBody.textContent = await loadSop(entry)
      ui.sopSource.textContent = `出處：${entry.file}`
    } catch {
      ui.sopBody.textContent = 'SOP 載入失敗。'
      ui.sopSource.textContent = ''
    }
    ui.sopSummary.replaceChildren(`💡 SOP 錦囊：${entry.title}`)
    if (entry.draft) ui.sopSummary.append(' ', el('span', 'badge-draft', '待確認'))
    ui.sop.hidden = false
    ui.sop.open = open
  }

  async function askNext() {
    const node = getNode(session, scenario)
    ui.choices.replaceChildren()
    ui.line.textContent = ''
    ui.announce.textContent = `${scenario.customer.name}（${MOOD_LABELS[session.mood]}）：${node.customer}`
    await typewrite(ui.line, node.customer)

    const hint = node.choices.find(c => c.sop)?.sop
    if (hint) await showSop(hint, false)
    else ui.sop.hidden = true

    node.choices.forEach((choice, index) => {
      const li = el('li')
      const button = el('button', 'choice fade-in', choice.text)
      button.type = 'button'
      button.style.setProperty('--i', index)
      button.addEventListener('click', () => onChoose(index))
      li.append(button)
      ui.choices.append(li)
    })
    ui.choices.querySelector('button')?.focus({ preventScroll: true })
  }

  let locked = false
  async function onChoose(index) {
    if (locked) return
    locked = true
    ui.choices.querySelectorAll('button').forEach(b => (b.disabled = true))

    const node = getNode(session, scenario)
    const picked = node.choices[index]
    session = choose(session, scenario, index)
    ui.bubble.classList.remove('bubble--idle')
    ui.bubble.textContent = `你：${picked.text}`
    render(ui, session)
    if (picked.sop) await showSop(picked.sop, true)

    if (session.finished) return finishPlay(ui, scenario, session, !picked.sop)
    await sleep(REACTION_PAUSE_MS)
    await askNext()
    locked = false
  }

  askNext()
}

function finishPlay(ui, scenario, session, autoGo) {
  const path = session.history.map(h => h.choiceIndex).join(',')
  const url = `result.html?id=${encodeURIComponent(scenario.id)}&path=${path}`
  ui.line.textContent = '演練結束！來看看你的成績。'
  const link = el('a', 'btn', '查看結算 →')
  link.href = url
  ui.finish.replaceChildren(link)
  link.focus()
  if (autoGo) setTimeout(() => (location.href = url), reducedMotion ? 0 : AUTO_RESULT_MS)
}

start()
