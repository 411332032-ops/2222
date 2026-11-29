import { loadCatalog, loadSop } from './content.js'
import { createSession, getNode, choose } from './engine.js'
import { MOOD_EMOJI } from './moods.js'
import { startMic } from './mic.js'
import { createDetector, dbToFraction, spokenLine } from './volume.js'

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
    voice: el('div', 'voice-host'),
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
  dialogue.append(ui.line, ui.choices, ui.voice, ui.sop, ui.finish, ui.announce)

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

const VOICE_TICK_MS = 50
const VOICE_DONE_PAUSE_MS = 700
const VOICE_NOTICE_MS = 1800
const VOICE_STATUS = {
  calibrating: ['先安靜一下，正在量環境音量…', ''],
  silent: ['請開口，大聲唸出上面的句子', ''],
  quiet: ['音量太小聲，請大聲一點！', 'warn'],
  ok: ['👍 音量 OK！', 'ok'],
  timeout: ['還是太小聲了，要再試一次嗎？', 'warn'],
}

let micBlocked = false // once the mic is refused or missing, later voice steps are skipped quietly
let activeMic = null
window.addEventListener('pagehide', () => activeMic?.stop())

function buildVoicePanel(text) {
  const panel = {
    root: el('div', 'voice'),
    fill: el('div', 'voice__fill'),
    mark: el('div', 'voice__mark'),
    status: el('p', 'voice__status', '請允許使用麥克風…'),
    skip: el('button', 'btn btn--ghost', '跳過'),
    retry: el('button', 'btn', '再試一次'),
  }
  panel.root.setAttribute('role', 'group')
  panel.root.setAttribute('aria-label', '音量練習')
  panel.status.setAttribute('role', 'status')
  panel.mark.hidden = true
  panel.skip.type = 'button'
  panel.retry.type = 'button'
  panel.retry.hidden = true
  const meter = el('div', 'voice__meter')
  meter.setAttribute('aria-hidden', 'true')
  meter.append(panel.fill, panel.mark)
  const actions = el('div', 'voice__actions')
  actions.append(panel.retry, panel.skip)
  panel.root.append(el('p', 'voice__title', '🎤 請大聲唸出這句話'), el('p', 'voice__line', `「${text}」`), meter, panel.status, actions)
  return panel
}

function setVoiceStatus(panel, status) {
  const [message, tone] = VOICE_STATUS[status]
  if (panel.status.textContent !== message) panel.status.textContent = message
  panel.status.className = `voice__status${tone ? ` voice__status--${tone}` : ''}`
  panel.fill.classList.toggle('voice__fill--low', status === 'quiet')
}

function listen(panel, mic) {
  return new Promise(resolve => {
    let timer = null
    let done = false
    const finish = () => {
      if (done) return
      done = true
      clearInterval(timer)
      resolve()
    }
    const begin = () => {
      const detector = createDetector()
      panel.retry.hidden = true
      timer = setInterval(() => {
        const db = mic.read()
        const result = detector.feed(db, performance.now())
        panel.fill.style.width = `${dbToFraction(db) * 100}%`
        if (result.loudDb !== null) {
          panel.mark.hidden = false
          panel.mark.style.left = `${dbToFraction(result.loudDb) * 100}%`
        }
        setVoiceStatus(panel, result.status)
        if (result.phase === 'loud') {
          clearInterval(timer)
          setTimeout(finish, VOICE_DONE_PAUSE_MS)
        } else if (result.phase === 'timeout') {
          clearInterval(timer)
          panel.retry.hidden = false
          panel.retry.focus()
        }
      }, VOICE_TICK_MS)
    }
    panel.skip.addEventListener('click', finish)
    panel.retry.addEventListener('click', begin)
    begin()
  })
}

// Practice step: the trainee reads the chosen line aloud and watches a live volume bar.
// It never blocks the scenario: skip, no microphone and denied permission all just continue.
async function voiceStep(ui, text) {
  if (micBlocked) return
  const panel = buildVoicePanel(text)
  ui.choices.hidden = true
  ui.voice.replaceChildren(panel.root)
  panel.skip.focus()
  try {
    try {
      activeMic = await startMic()
    } catch (e) {
      micBlocked = true
      panel.status.textContent = e.message === 'mic-denied' ? '沒有取得麥克風權限，略過音量練習。' : '找不到麥克風，略過音量練習。'
      await new Promise(resolve => setTimeout(resolve, VOICE_NOTICE_MS))
      return
    }
    await listen(panel, activeMic)
  } finally {
    activeMic?.stop()
    activeMic = null
    ui.voice.replaceChildren()
    ui.choices.hidden = false
  }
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
    const line = spokenLine(picked.text)
    if (picked.speak && line) {
      try {
        await voiceStep(ui, line)
      } catch {
        // the volume practice is optional: never let it freeze the scenario
      }
    }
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
