import { runEmbers } from './embers.js'

const element = (selector) => document.querySelector(selector)
const menu = element('#menu')
const toggle = element('#menu-toggle')
const header = element('.topbar')
function showMenu(open) {
  menu.classList.toggle('open', open)
  toggle.setAttribute('aria-expanded', open)
  toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu')
}
toggle.onclick = () => showMenu(!menu.classList.contains('open'))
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
window.addEventListener('resize', reflectLocation)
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
let index = 0
function changeShot(step) {
  index = (index + step + gallery.length) % gallery.length
  const [file, label, description] = gallery[index]
  still.src = './media/' + file + '.jpg'
  still.alt = description
  element('#count').textContent = '0' + (index + 1) + ' / 05'
  element('#scene').textContent = label
}
element('#next').onclick = () => changeShot(1)
element('#previous').onclick = () => changeShot(-1)

const dialog = element('#viewer')
const media = element('#media')
function view(content, label) {
  element('.viewer-bar span').textContent = label
  dialog.setAttribute('aria-label', label)
  media.replaceChildren(content)
  dialog.showModal()
  mix()
}
element('.enlarge').onclick = () => {
  const image = new Image()
  image.src = still.src
  image.alt = still.alt
  view(image, gallery[index][1])
}
element('.trailer').onclick = () => {
  const frame = document.createElement('iframe')
  frame.title = 'Desperate Battles gameplay trailer'
  frame.allow = 'autoplay; fullscreen'
  frame.src = './play/?trailer=1'
  view(frame, 'In-engine trailer')
}
element('.viewer-bar button').onclick = () => dialog.close()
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
