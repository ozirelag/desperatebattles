import {
  axes,
  heldActions,
  flightActions,
  menuActions,
  axisCount,
  buttonCount,
  deviceKey,
  profileFor,
  saveProfile,
} from '../core/Controllers.js'

const panels = new WeakMap()
const element = (tag, value) => {
  const el = document.createElement(tag)
  if (value !== undefined) el.textContent = value
  return el
}

function choices(pad, axis) {
  const list = [['', 'Unassigned']]
  if (axis) {
    for (let i = 0; i < axisCount(pad); i++)
      list.push([`a${i}+`, `Axis ${i} (+)`], [`a${i}-`, `Axis ${i} (−)`])
  } else for (let i = 0; i < buttonCount(pad); i++) list.push([`b${i}`, `Button ${i}`])
  return list
}

// Render only when topology/profile mode changes, not on every animation frame.
// Device names are untrusted text, never HTML or selectors.
export function renderControllerSettings(root, pads, status, game) {
  const signature = JSON.stringify([status, pads.map((p) => [p.index, deviceKey(p)])])
  let view = panels.get(root)
  if (view?.signature !== signature) {
    const restore = view?.focusIndex
    root.replaceChildren()
    root.append(element('p', status || 'Connected controllers. Standard-mapped gamepads work automatically.'))
    view = { signature, monitors: new Map(), fields: new Map(), last: -Infinity }
    panels.set(root, view)
    for (const pad of pads) {
      const profile = profileFor(game.settings, pad)
      const field = element('fieldset')
      field.append(element('legend', `Controller ${pad.index}: ${String(pad.id || 'Unnamed').slice(0, 256)}`))
      const mode = element('label', 'Use custom mapping ')
      const checkbox = element('input')
      checkbox.type = 'checkbox'
      checkbox.checked = !profile.standard
      checkbox.disabled = pad.mapping !== 'standard'
      mode.append(checkbox)
      field.append(mode)
      checkbox.addEventListener('change', () => {
        saveProfile(game.settings, pad, { custom: checkbox.checked })
        game.persist()
        view.focusIndex = pad.index
        view.signature = null
      })
      const monitor = element('p')
      view.monitors.set(pad.index, monitor)
      field.append(monitor)
      if (!profile.standard) {
        for (const [group, actions] of Object.entries({
          axes,
          held: heldActions,
          flight: flightActions,
          menu: menuActions,
        })) {
          const details = element('details')
          details.open = group === 'axes'
          details.append(
            element(
              'summary',
              {
                axes: 'Analog flight axes',
                held: 'Held flight buttons',
                flight: 'Flight commands',
                menu: 'Menu commands',
              }[group]
            )
          )
          for (const action of actions) {
            const label = element('label', action + ' ')
            label.className = 'choice-setting'
            const select = element('select')
            for (const [value, name] of choices(pad, group === 'axes')) {
              const option = element('option', name)
              option.value = value
              select.append(option)
            }
            select.value = profile[group][action]
            // Identical devices share bindings but retain independent live state.
            const key = JSON.stringify([profile.key, group, action])
            if (!view.fields.has(key)) view.fields.set(key, [])
            const peers = view.fields.get(key)
            peers.push(select)
            select.addEventListener('change', () => {
              const current = profileFor(game.settings, pad)
              saveProfile(game.settings, pad, {
                custom: true,
                [group]: { ...current[group], [action]: select.value },
              })
              for (const peer of peers) peer.value = select.value
              game.persist()
            })
            label.append(select)
            details.append(label)
          }
          field.append(details)
        }
      }
      root.append(field)
      if (restore === pad.index) checkbox.focus()
    }
  }
  const now = performance.now()
  if (now - view.last < 150) return
  view.last = now
  for (const pad of pads) {
    const monitor = view.monitors.get(pad.index)
    const values = Array.from(pad.axes)
      .slice(0, axisCount(pad))
      .map((v, i) => `${i}: ${Number.isFinite(v) ? v.toFixed(2) : '–'}`)
    const buttons = Array.from(pad.buttons)
      .slice(0, buttonCount(pad))
      .flatMap((b, i) => (b?.pressed ? [i] : []))
    const text = `Axes: ${values.join(' | ') || 'none'} · Pressed buttons: ${buttons.join(', ') || 'none'}`
    if (monitor && monitor.textContent !== text) monitor.textContent = text
  }
}
