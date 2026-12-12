import { bindings, keyCap, label } from '../core/Input.js'
import { button, panel, esc, fullscreenAvailable } from './Menu.js'

export function settingsPanel(s, tab = 'Flight') {
  const range = (k, title, min = 0, max = 1) =>
    `<label class="range-setting">${title} <input type="range" min="${min}" max="${max}" step=".01" data-setting="${k}" value="${s[k]}"><output>${Math.round(s[k] * 100)}%</output></label>`
  const flag = (k, title) =>
    `<label>${title}<input type="checkbox" data-setting="${k}" ${s[k] ? 'checked' : ''}></label>`
  const select = (k, title, values) =>
    `<label class="choice-setting">${title}<select data-setting="${k}">${Object.entries(values)
      .map(([key, text]) => `<option value="${key}"${s[k] === key ? ' selected' : ''}>${text}</option>`)
      .join('')}</select></label>`
  const options = {
    Flight:
      select('touchControls', 'Touch controls', { auto: 'Automatic', on: 'Always on', off: 'Off' }) +
      range('sensitivity', 'Mouse sensitivity', 0.1, 3) +
      range('deadzone', 'Stick dead zone', 0, 0.55) +
      flag('invert', 'Invert vertical axis') +
      flag('advanced', 'Newtonian flight · unassisted thrust') +
      flag('freeSpin', 'Free rotation · coast after turning') +
      '<small>In Newtonian flight, cut thrust to coast. Turn to aim without changing course. Brake applies counterthrust and stops rotation.</small>' +
      flag('minimal', 'Minimal HUD'),
    Controllers:
      '<small>Connect a USB or Bluetooth controller, then press a button. Standard gamepads use the existing layout. For other devices assign axes and buttons below, using the live readings. Thrust is relative, not an absolute throttle position. Return all mapped controls to neutral before flight.</small>' +
      '<div id="controller-config"></div>',
    Video:
      select('quality', 'Resolution', {
        low: 'Low · 70%',
        medium: 'Medium · 100%',
        high: 'High · native up to 160%',
      }) +
      flag('bloom', 'Particle glow') +
      flag('reduced', 'Reduce camera motion') +
      flag('flashes', 'Impact flashes') +
      flag('metrics', 'Performance overlay') +
      (fullscreenAvailable() ? button('fullscreen', 'Toggle fullscreen') : ''),
    Audio:
      flag('muted', 'Mute all') +
      range('music', 'Music') +
      range('ambience', 'Ambience') +
      range('effects', 'Effects') +
      range('comms', 'Communications'),
    Keys:
      '<small>Use a physical keyboard to rebind keys. Select a binding and press its replacement. Escape cancels. Conflicting keys swap. Binding a number overrides its throttle preset.</small>' +
      Object.keys(bindings)
        .map((k) => '<label>' + label(k) + button('bind-' + k, esc(keyCap(s.keys[k]))) + '</label>')
        .join('') +
      button('defaults', 'Reset bindings'),
  }
  return panel(
    'Settings',
    '<div class="tabs settings-tabs">' +
      Object.keys(options)
        .map((k) => button('options-' + k, k, tab === k ? 'on' : ''))
        .join('') +
      '</div>' +
      options[tab]
  )
}
