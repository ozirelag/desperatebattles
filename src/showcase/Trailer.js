import { Renderer } from '../rendering/Renderer.js'
import { Sound } from '../audio/Sound.js'
import { bindings } from '../core/Input.js'
import { gameTitle, icon } from '../ui/Menu.js'
import { FlightReel, frameRate, duration, length, launch, finale } from './FlightReel.js'
import './trailer.css'

const markup = `
  <div class="reel-card" id="reel-opening">
    <div>One ship.<br><em>Five outposts.</em></div>
  </div>
  <div class="reel-card" id="reel-ending">
    <h1 aria-label="${gameTitle}">
      <span class="wordmark">Desperate <span>Battles</span></span>
      <span class="subtitle">The Final Outpost</span>
    </h1>
  </div>
  <div class="reel-signal" id="reel-signal" role="status"></div>
  <div id="reel-cut"></div>
  <div class="reel-controls" role="group" aria-label="Trailer controls">
    <button id="reel-play"></button>
    <button id="reel-audio" aria-label="Unmute trailer">${icon('mute')}</button>
    <input id="reel-track" type="range" aria-label="Trailer position" min="0" max="${duration}" step="0.1" value="0">
    <span id="reel-time"></span>
    <button id="reel-replay" aria-label="Replay trailer">${icon('continue')}</button>
  </div>`
const play =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6 4l14 8L6 20z"/></svg>'
const pause = '<svg viewBox="0 0 24 24" aria-hidden="true"><path stroke-width="4" d="M8 5v14M16 5v14"/></svg>'
const clock = (seconds) => '0:' + String(Math.floor(seconds)).padStart(2, '0')
const get = (id) => document.getElementById('reel-' + id)
const captions = [
  [4.4, 8.35, 'Halcyon   /   Distress call', 'Kestrel, they’re through our perimeter.'],
  [9.3, 12.1, 'Kestrel   /   Jump drive', 'Hold on, Halcyon. I’m inbound.'],
  [26.4, 30.85, 'Halcyon   /   Dock control', 'All clear. Welcome home, Kestrel.'],
]

export function startTrailer() {
  const ui = document.getElementById('interface')
  ui.innerHTML = markup
  ui.classList.add('reel')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const settings = {
    keys: bindings,
    muted: true,
    reduced,
    flashes: false,
    quality: 'medium',
    bloom: true,
    music: 0.7,
    ambience: 0.45,
    comms: 0.6,
    effects: 0.54,
  }
  const renderer = new Renderer()
  const audio = new Sound(settings)
  const playButton = get('play'),
    audioButton = get('audio'),
    track = get('track')
  const signal = get('signal')
  let reel = new FlightReel()
  let playing = false
  let previous = 0,
    elapsed = 0,
    request = 0,
    lastCaption

  function draw(dt = 0) {
    const f = reel.frame
    const t = f / frameRate
    const s = reel.current
    renderer.draw(s, 'flight', settings, s ? s.time : t, dt)
    get('opening').hidden = f >= launch
    get('ending').hidden = f < finale
    const fade = Math.min(Math.abs(f - launch), Math.abs(f - finale)) / (frameRate * 0.46)
    get('cut').style.opacity = Math.max(0, 1 - fade)
    const caption = captions.find(([start, end]) => start <= t && t < end)
    if (caption !== lastCaption) {
      lastCaption = caption
      signal.innerHTML = caption ? `<small>${caption[2]}</small>${caption[3]}` : ''
    }
    if (!track.matches(':active')) track.value = t
    track.setAttribute('aria-valuetext', clock(t) + ' of ' + clock(duration))
    get('time').textContent = clock(t) + ' / ' + clock(duration)
  }

  function event(e, sim) {
    renderer.event(e, sim.time)
    audio.event(e, sim)
  }

  function tick(now) {
    const dt = previous ? Math.max(0, Math.min(0.15, (now - previous) / 1000)) : 0
    previous = now
    elapsed += dt
    const frame = Math.floor(elapsed * frameRate)
    if (frame > reel.frame) {
      reel.advance(frame, event)
      audio.update(reel.current)
      draw(dt)
    }
    if (reel.frame === length) setPlaying(false)
    else request = requestAnimationFrame(tick)
  }

  // Replaying inputs skips rendering and audio. Retain recent impacts so
  // pausing on a breakup still shows the pieces in flight after a seek.
  function seek(t) {
    elapsed = Math.max(0, Math.min(t, duration))
    previous = 0
    reel = new FlightReel()
    const target = Math.round(elapsed * frameRate)
    reel.advance(Math.max(0, target - Math.ceil(3.4 * frameRate)))
    reel.advance(target, (e, s) => {
      if (renderer.sim !== s || renderer.sector !== s.sector) renderer.sync(s)
      renderer.event(e, s.time)
    })
    const sinceBlast = reel.ship.time - renderer.burstAt
    draw(Math.max(0, sinceBlast))
  }

  function setPlaying(active) {
    cancelAnimationFrame(request)
    previous = 0
    playing = active
    if (playing) {
      if (reel.frame === length) seek(0)
      if (!settings.muted) audio.unlock()
      request = requestAnimationFrame(tick)
    } else if (audio.ctx) {
      audio.ctx.suspend().catch(() => {})
    }
    playButton.innerHTML = playing ? pause : play
    playButton.setAttribute('aria-label', playing ? 'Pause trailer' : 'Play trailer')
  }

  function toggleAudio() {
    settings.muted = !settings.muted
    if (!settings.muted && playing) audio.unlock()
    if (audio.ctx) audio.levels(false)
    audioButton.innerHTML = icon(settings.muted ? 'mute' : 'sound')
    audioButton.setAttribute('aria-label', settings.muted ? 'Unmute trailer' : 'Mute trailer')
  }

  playButton.onclick = () => setPlaying(!playing)
  audioButton.onclick = toggleAudio
  get('replay').onclick = () => {
    seek(0)
    setPlaying(true)
  }
  track.oninput = () => seek(track.valueAsNumber)
  // The controls replace their icon on activation. Check the original
  // propagation path even if the clicked SVG has already been detached.
  const controls = ui.querySelector('.reel-controls')
  ui.addEventListener('click', (e) => {
    if (!e.composedPath().includes(controls)) setPlaying(!playing)
  })
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return
    if (e.key === 'Escape') {
      setPlaying(false)
      parent.postMessage('close-trailer', location.origin)
    } else if (e.code === 'Space' && !e.target.closest('button')) {
      e.preventDefault()
      setPlaying(!playing)
    } else if (e.code === 'KeyM') toggleAudio()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) setPlaying(false)
  })
  window.addEventListener('resize', () => draw())
  window.addEventListener('pagehide', () => setPlaying(false))
  draw()
  setPlaying(!reduced)
}
