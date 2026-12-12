import './style.css'
import './ui/credits.css'
import './ui/shipyard.css'
import './ui/fittingAdvice.css'
import './ui/trials.css'
import './ui/mobilePanels.css'
import './ui/mobileConsoles.css'
import './ui/touchFlight.css'
import { Game } from './core/Game.js'

const canvas = document.querySelector('#space')
const params = new URLSearchParams(location.search)
if (canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' })) {
  if (params.get('trailer') === '1')
    import('./showcase/Trailer.js').then(({ startTrailer }) => startTrailer())
  else {
    // Keep editable panels above the software keyboard on browsers that
    // resize only the visual viewport. Leave pinch zoom under browser control.
    const viewport = window.visualViewport
    if (viewport) {
      const update = () => {
        const style = document.documentElement.style
        const keyboard = viewport.scale === 1 && viewport.height < innerHeight - 60
        style.setProperty('--app-height', keyboard ? viewport.height + 'px' : '100dvh')
        style.setProperty('--app-top', keyboard ? viewport.offsetTop + 'px' : '0px')
      }
      viewport.addEventListener('resize', update)
      viewport.addEventListener('scroll', update)
      update()
    }
    const game = new Game()
    if (params.get('credits') === '1') game.activate('credits')
    else if (params.get('shipyard') === '1') game.openYard(location.hash, params.get('trial'))
  }
} else {
  document.querySelector('main').innerHTML =
    '<div class="veil"><section class="panel"><article><h2>WebGL 2 required</h2><p>Enable hardware acceleration or use a browser with WebGL 2 support.</p><a href="../" target="_top">Return to the website</a></article></section></div>'
}
