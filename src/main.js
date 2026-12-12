import './style.css'
import { Game } from './core/Game.js'

const canvas = document.querySelector('#space')
const trailer = new URLSearchParams(location.search).get('trailer') === '1'
if (canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' })) {
  if (trailer) import('./showcase/Trailer.js').then(({ startTrailer }) => startTrailer())
  else new Game()
} else {
  document.querySelector('main').innerHTML =
    '<div class="veil"><section class="panel"><article><h2>WebGL 2 required</h2><p>Enable hardware acceleration or use a desktop browser with WebGL 2 support.</p><a href="../" target="_top">Return to the website</a></article></section></div>'
}
