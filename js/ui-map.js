import { loadCatalog } from './content.js'
import { getBestStars } from './storage.js'
import { MOOD_EMOJI } from './moods.js'

const mapEl = document.getElementById('map')

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function starsText(count) {
  return '★'.repeat(count) + '☆'.repeat(3 - count)
}

function renderCard(item, index) {
  const { meta, scenario, error } = item
  const playable = !error && scenario
  const card = el(playable ? 'a' : 'div', 'card')
  if (playable) {
    card.href = `play.html?id=${encodeURIComponent(meta.id)}`
    card.classList.add('float-glow')
  } else {
    card.classList.add(error ? 'card--error' : 'card--disabled')
  }

  card.append(el('span', 'card__level', `第 ${index + 1} 關`))

  const faces = el('div', 'card__faces')
  faces.append(el('span', 'card__icon', meta.icon))
  const mood = scenario?.customer.mood
  const customer = el('span', `card__customer${mood ? ` mood-${mood}` : ''}`, mood ? MOOD_EMOJI[mood] : '🤖')
  customer.setAttribute('aria-hidden', 'true')
  faces.append(customer)
  card.append(faces)

  card.append(el('h2', 'card__title', meta.title), el('p', 'card__tag', meta.tag))

  if (playable) {
    const stars = getBestStars(meta.id)
    const starsEl = el('p', 'card__stars', starsText(stars))
    starsEl.setAttribute('role', 'img')
    starsEl.setAttribute('aria-label', `最佳成績 ${stars} 顆星`)
    card.append(starsEl)
  } else if (error) {
    card.append(el('p', 'card__status', `情境檔有問題：${error}`))
  } else {
    card.append(el('p', 'card__status', '未開放'))
  }
  return card
}

function renderError() {
  const box = el('div', 'notice')
  box.setAttribute('role', 'alert')
  box.append(el('p', null, '關卡載入失敗，請檢查網路後再試一次。'))
  const retry = el('button', 'btn', '重試')
  retry.type = 'button'
  retry.addEventListener('click', start)
  box.append(retry)
  mapEl.replaceChildren(box)
}

async function start() {
  mapEl.replaceChildren(el('p', 'notice', '載入關卡中…'))
  let catalog
  try {
    catalog = await loadCatalog()
  } catch {
    renderError()
    return
  }
  if (!catalog.items.length) {
    mapEl.replaceChildren(el('p', 'notice', '目前還沒有任何情境，請把情境檔放進 content/scenarios/。'))
    return
  }
  const list = el('ol', 'quest-list')
  catalog.items.forEach((item, i) => {
    const li = el('li', 'fade-in')
    li.style.setProperty('--i', i)
    li.append(renderCard(item, i))
    list.append(li)
  })
  mapEl.replaceChildren(list)
}

start()
