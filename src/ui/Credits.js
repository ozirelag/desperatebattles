import { creditShotSeconds as duration } from '../configuration/credits.js'
import { button, esc, gameTitle } from './Menu.js'

export const directorCredit = 'Directed by : Steve Drucker (steve@druckerdataworks.com)'
const chapters = [
  {
    cue: 'dawn',
    caption: 'Meridian  /  First light',
    role: 'Directed by :',
    name: 'Steve Drucker',
    detail: '(<a href="mailto:steve@druckerdataworks.com">steve@druckerdataworks.com</a>)',
  },
  {
    cue: 'orbital',
    caption: 'Halcyon  /  Orbital defense fleet',
    role: 'Built with',
    name: 'OpenAI Codex',
    detail:
      'Three.js &nbsp;·&nbsp; WebGL 2 &nbsp;·&nbsp; Vite<br>Original ships and worlds rendered in real time',
  },
  {
    cue: 'approach',
    caption: 'The rim  /  Veyr vanguard',
    role: 'Sound &amp; score',
    name: 'Web Audio',
    detail:
      'Procedural synthesis and adaptive music<br>Typography · Orbitron, Anton, Rajdhani and IBM Plex Mono',
  },
  {
    cue: 'homeward',
    caption: 'Last Light  /  Outbound',
    role: 'The Final Outpost',
    name: 'Desperate Battles',
    detail: 'To every pilot who answered the call, thank you.',
  },
]

function card(i) {
  const { role, name, detail } = chapters[i]
  return `<section class="reel-card" ${i === 0 ? 'aria-label="' + esc(directorCredit) + '"' : ''}><div class="reel-role">${role}</div> <h2>${name}</h2> <div class="reel-detail">${detail}</div></section>`
}
export function creditsMarkup() {
  return `<article class="credits" aria-label="${gameTitle} credits">
    <div class="reel-shade"></div>
    <div class="reel-bar"><span class="insignia"></span><b>Desperate Battles</b><span>Credits</span>
      ${button('credit-sound', 'Enable sound', 'reel-sound')}
      ${button('back', 'Exit <kbd>Esc</kbd>')}</div>
    <div class="reel-text" aria-live="polite" aria-atomic="true">${card(0)}</div>
    <div class="reel-scene"><i></i><span>${chapters[0].caption}</span></div>
    <div class="reel-cut"></div>
    <div class="reel-controls">
      <div class="reel-track" aria-hidden="true">${chapters.map(() => '<span><i></i></span>').join('')}</div>
      <div class="reel-buttons">
        ${button('prev-credit', '←', '', 'aria-label="Previous credit" title="Previous (←)"')}
        ${button('toggle-credit', 'Pause', 'reel-toggle', 'title="Play or pause (Space)"')}
        ${button('next-credit', '→', '', 'aria-label="Next credit" title="Next (→)"')}
      </div>
      <a href="../licenses.txt" target="_blank" rel="noopener">License notices ↗</a>
    </div></article>`
}

// Store one playhead for the caption, the score, and the camera. At each cut
// the outgoing shot reaches black before the incoming one becomes visible.
export class Credits {
  constructor(reduced = false) {
    this.reduced = reduced
    this.paused = reduced
    this.time = 0
    this.painted = -1
  }
  get end() {
    return this.time >= duration * chapters.length
  }
  get chapter() {
    return Math.min(chapters.length - 1, Math.floor(this.time / duration))
  }
  get progress() {
    return this.time / duration - this.chapter
  }
  get cue() {
    return chapters[this.chapter].cue
  }
  advance(dt) {
    if (this.paused) return
    const next = Math.min(duration * chapters.length, this.time + dt)
    // Fractional frame times can otherwise delay a cut by a whole refresh.
    const cut = Math.round(next / duration) * duration
    this.time = Math.abs(next - cut) < 1e-9 ? cut : next
    if (this.end) this.paused = true
  }
  action(id) {
    if (id === 'toggle-credit') {
      if (this.end) this.time = 0
      this.paused = !this.paused
    } else {
      const i = this.chapter + (id === 'next-credit' ? 1 : -1)
      this.time = ((i + chapters.length) % chapters.length) * duration
      this.manual = true
    }
  }
  paint(root, audible = false) {
    if (this.audible !== audible) {
      this.audible = audible
      const sound = root.querySelector('.reel-sound')
      sound.textContent = audible ? 'Mute' : 'Enable sound'
      sound.setAttribute('aria-pressed', String(audible))
    }
    const i = this.chapter,
      t = this.progress
    if (this.painted !== i) {
      root.querySelector('.reel-text').innerHTML = card(i)
      root.querySelector('.reel-scene span').textContent = chapters[i].caption
      this.painted = i
    }
    const label = this.end ? 'Replay' : this.paused ? 'Play' : 'Pause'
    if (this.label !== label) {
      root.querySelector('.reel-toggle').textContent = label
      this.label = label
    }
    root.querySelectorAll('.reel-track i').forEach((bar, n) => {
      bar.style.transform = 'scaleX(' + (n < i ? 1 : n === i ? t : 0) + ')'
    })
    const out = i < chapters.length - 1 ? Math.max(0, (t - 0.92) / 0.08) : 0
    const fadeIn = i > 0 && !this.manual ? Math.max(0, 1 - t / 0.08) : 0
    if (t > 0.08) this.manual = false
    const still = this.paused || this.reduced
    root.style.setProperty('--cut', still ? 0 : Math.max(out, fadeIn))
    root.style.setProperty('--drift', this.reduced ? '0px' : t * 1.45 + 'vw')
  }
}
