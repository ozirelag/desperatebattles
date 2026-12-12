import './style.css'
import './ui/credits.css'
import './ui/shipyard.css'
import './ui/fittingAdvice.css'
import './ui/trials.css'
import { Game } from './core/Game.js'

const canvas = document.querySelector('#space')
const trailer = new URLSearchParams(location.search).get('trailer') === '1'
if (canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' })) {
  if (trailer) import('./showcase/Trailer.js').then(({ startTrailer }) => startTrailer())
  else {
    const game = new Game()
    const params = new URLSearchParams(location.search)
    if (params.get('credits') === '1') game.activate('credits')
    else if (params.get('shipyard') === '1') game.openYard(location.hash)
  }
} else {
  document.querySelector('main').innerHTML =
    '<div class="veil"><section class="panel"><article><h2>WebGL 2 required</h2><p>Enable hardware acceleration or use a desktop browser with WebGL 2 support.</p><a href="../" target="_top">Return to the website</a></article></section></div>'
}
