import { runEmbers } from './embers.js'
import './gallery.css'

const element = (selector) => document.querySelector(selector)
const menu = element('#menu')
const toggle = element('#menu-toggle')
const header = element('.topbar')
function showMenu(open) {
  menu.classList.toggle('open', open)
  toggle.setAttribute('aria-expanded', open)
  toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu')
}
toggle.onclick = (event) => {
  const open = !menu.classList.contains('open')
  showMenu(open)
  // The links precede the disclosure in the tab order.
  if (open && !event.detail) menu.querySelector('a').focus()
}
document.addEventListener('focusin', (event) => {
  if (!menu.contains(event.target) && !toggle.contains(event.target)) showMenu(false)
})
document.addEventListener('click', (event) => {
  if (!toggle.contains(event.target)) showMenu(false)
})
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && menu.classList.contains('open')) {
    showMenu(false)
    toggle.focus()
  }
})
const locations = [...menu.querySelectorAll('a[href^="#"]')].map((link) => [link, element(link.hash)])
function reflectLocation() {
  header.classList.toggle('solid', scrollY > 30)
  const active = locations.findLast(([, section]) => section.getBoundingClientRect().top < innerHeight * 0.35)
  for (const item of locations) {
    if (item === active) item[0].setAttribute('aria-current', 'location')
    else item[0].removeAttribute('aria-current')
  }
}
window.addEventListener('scroll', reflectLocation, { passive: true })
window.addEventListener('resize', () => {
  if (menu.classList.contains('open') && !toggle.offsetWidth) showMenu(false)
  reflectLocation()
})
reflectLocation()
runEmbers(element('#embers'))

// Defer the fleet geometry and renderer until the viewer is close to the screen.
const bay = element('#hangar')
const observer = new IntersectionObserver(
  ([entry]) => {
    if (!entry.isIntersecting) return
    observer.disconnect()
    import('./hangar.js')
      .then(({ mountHangar }) => mountHangar(bay))
      .catch(() => {
        bay.innerHTML =
          '<p>Ship models could not load. <a href="./manual/">Read the flight manual</a> or reload this page to try again.</p>'
      })
  },
  { rootMargin: '400px' }
)
observer.observe(bay)

const gallery = [
  ['intercept', 'First-person combat', 'Firing a beam at a Veyr Scout in the Kestrel cockpit'],
  ['galaxy', 'Galactic strategy', 'The 100-sector tactical map with relay positions and a planned jump'],
  ['jump', 'Hyperspace', 'A hyperspace corridor streaking past the cockpit on the way to sector E7'],
  ['impact', 'Fleet interception', 'A Veyr ship breaks apart against the light of a pink planet'],
  ['meridian', 'Docking approach', 'The Kestrel approaches the illuminated central bay at Meridian'],
]
const still = element('#still')
const enlarge = element('.enlarge')
const dialog = element('#viewer')
const media = element('#media')
const viewerTitle = element('.viewer-bar span')
const closeViewer = element('.viewer-bar button')
const enlarged = new Image()
const viewerControls = document.createElement('div')
viewerControls.className = 'viewer-controls'
closeViewer.before(viewerControls)
viewerTitle.setAttribute('aria-live', 'polite')
enlarge.setAttribute('aria-haspopup', 'dialog')
let index = 0
function setViewerTitle(label) {
  viewerTitle.textContent = label
  dialog.setAttribute('aria-label', label)
}
function syncImage() {
  enlarged.src = still.src
  enlarged.alt = still.alt
  viewerTitle.dataset.count = element('#count').textContent
  setViewerTitle(gallery[index][1])
}
function changeShot(step) {
  index = (index + step + gallery.length) % gallery.length
  const [file, label, description] = gallery[index]
  still.src = './media/' + file + '.jpg'
  still.alt = description
  element('#count').textContent = [index + 1, gallery.length]
    .map((n) => String(n).padStart(2, '0'))
    .join(' / ')
  element('#scene').textContent = label
  if (dialog.open && enlarged.isConnected) syncImage()
}

// Both surfaces share the same frame and accessible button labels. The
// trailer uses the same dialog without inheriting screenshot interactions.
for (const [selector, step] of [
  ['#previous', -1],
  ['#next', 1],
]) {
  const original = element(selector)
  const copy = original.cloneNode(true)
  copy.removeAttribute('id')
  viewerControls.append(copy)
  original.onclick = copy.onclick = () => changeShot(step)
}
function onArrow(event) {
  if (event.altKey || event.ctrlKey || event.metaKey || (dialog.open && !enlarged.isConnected)) return
  if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
    event.preventDefault()
    changeShot(event.key === 'ArrowRight' ? 1 : -1)
  }
}
element('.gallery').addEventListener('keydown', onArrow)
dialog.addEventListener('keydown', onArrow)

// Leave scrolling, multitouch and zoomed-image panning to the browser.
// Cancel the synthetic tap only after a deliberate horizontal swipe.
function bindSwipes(surface) {
  let start
  function begin(event) {
    start = event.touches.length === 1 && !(window.visualViewport?.scale > 1) ? event.touches[0] : null
  }
  function finish(event) {
    const first = start
    start = null
    const last = event.changedTouches[0]
    if (
      !first ||
      event.touches.length ||
      first.identifier !== last.identifier ||
      window.visualViewport?.scale > 1
    )
      return
    const dx = last.clientX - first.clientX
    const dy = last.clientY - first.clientY
    if (Math.abs(dx) < Math.max(36, Math.abs(dy) * 1.5)) return
    if (event.cancelable) event.preventDefault()
    changeShot(dx < 0 ? 1 : -1)
  }
  surface.addEventListener('touchstart', begin, { passive: true })
  surface.addEventListener('touchcancel', () => (start = null), { passive: true })
  surface.addEventListener('touchend', finish, { passive: false })
}
bindSwipes(enlarge)
bindSwipes(enlarged)
function view(content) {
  viewerControls.hidden = content !== enlarged
  media.replaceChildren(content)
  dialog.showModal()
  mix()
}
enlarge.onclick = () => {
  syncImage()
  view(enlarged)
}
element('.trailer').onclick = () => {
  const frame = document.createElement('iframe')
  frame.title = 'Desperate Battles gameplay trailer'
  frame.allow = 'autoplay; fullscreen'
  frame.src = './play/?trailer=1'
  delete viewerTitle.dataset.count
  setViewerTitle('In-engine trailer')
  view(frame)
}
closeViewer.onclick = () => dialog.close()
dialog.addEventListener('click', (e) => {
  if (e.target === dialog) dialog.close()
})
window.addEventListener('message', (e) => {
  if (
    e.origin === location.origin &&
    e.source === media.querySelector('iframe')?.contentWindow &&
    e.data === 'close-trailer'
  )
    dialog.close()
})
dialog.addEventListener('close', () => {
  media.replaceChildren()
  mix()
})

// Use the in-game title score, always opt-in and silent while the trailer is open.
const sound = element('#sound')
const prefs = { muted: false, music: 0.58, effects: 0, ambience: 0.12, comms: 0 }
let score,
  enabled = false,
  musicTimer
function mix() {
  if (!score?.ctx) return
  clearInterval(musicTimer)
  if (enabled && !document.hidden && !dialog.open) {
    score.unlock()
    musicTimer = setInterval(() => score.update(null), 50)
  } else score.ctx.suspend().catch(() => {})
}
sound.onclick = async () => {
  if (!score) {
    sound.disabled = true
    try {
      const { Sound } = await import('../audio/Sound.js')
      score = new Sound(prefs)
      score.unlock()
      if (!score.ctx) throw Error('Unavailable')
    } catch {
      element('#sound-text').textContent = 'Audio unavailable'
      sound.setAttribute('aria-label', 'Audio unavailable')
      return
    }
    sound.disabled = false
  }
  enabled = !enabled
  sound.setAttribute('aria-pressed', enabled)
  element('#sound-text').textContent = enabled ? 'Audio on' : 'Audio off'
  mix()
}
document.addEventListener('visibilitychange', mix)
window.addEventListener('pagehide', () => clearInterval(musicTimer))
window.addEventListener('pageshow', mix)
