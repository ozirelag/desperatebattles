import { bindings, keyCap, label } from '../core/Input.js'
import { button, panel, esc } from './Menu.js'

export function settingsPanel(s, tab = 'Flight') {
  const range = (k, title, min = 0, max = 1) =>
    `<label>${title} <input type="range" min="${min}" max="${max}" step=".01" data-setting="${k}" value="${s[k]}"><output>${Math.round(s[k] * 100)}%</output></label>`
  const flag = (k, title) =>
    `<label>${title}<input type="checkbox" data-setting="${k}" ${s[k] ? 'checked' : ''}></label>`
  const options = {
    Flight:
      range('sensitivity', 'Mouse sensitivity', 0.1, 3) +
      range('deadzone', 'Stick dead zone', 0, 0.55) +
      flag('invert', 'Invert vertical axis') +
      flag('advanced', 'Advanced flight · reduced stabilization') +
      flag('minimal', 'Minimal HUD'),
    Video:
      `<label>Resolution <select data-setting="quality">${['low', 'medium', 'high'].map((q, i) => '<option value="' + q + '" ' + (s.quality === q ? 'selected' : '') + '>' + ['Low · 70%', 'Medium · 100%', 'High · native up to 160%'][i] + '</option>').join('')}</select></label>` +
      flag('bloom', 'Particle glow') +
      flag('reduced', 'Reduce camera motion') +
      flag('flashes', 'Impact flashes') +
      flag('metrics', 'Performance overlay') +
      button('fullscreen', 'Toggle fullscreen'),
    Audio:
      flag('muted', 'Mute all') +
      range('music', 'Music') +
      range('ambience', 'Ambience') +
      range('effects', 'Effects') +
      range('comms', 'Communications'),
    Keys:
      '<small>Select a binding and press its replacement. Escape cancels. Conflicting keys swap. Binding a number overrides its throttle preset.</small>' +
      Object.keys(bindings)
        .map((k) => '<label>' + label(k) + button('bind-' + k, esc(keyCap(s.keys[k]))) + '</label>')
        .join('') +
      button('defaults', 'Reset bindings'),
  }
  return panel(
    'Settings',
    '<div class="tabs">' +
      Object.keys(options)
        .map((k) => button('options-' + k, k, tab === k ? 'on' : ''))
        .join('') +
      '</div>' +
      options[tab]
  )
}
