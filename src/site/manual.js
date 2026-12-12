// Keep the full section list accessible on wide screens or if scripts are disabled.
const menu = document.querySelector('.guide nav')
const toggle = menu.querySelector('button')
const header = document.querySelector('.topbar')
const narrow = matchMedia('(max-width: 960px)')
function collapse() {
  toggle.setAttribute('aria-expanded', 'false')
}
function adapt() {
  collapse()
  toggle.hidden = !narrow.matches
}
toggle.addEventListener('click', () => {
  const open = toggle.getAttribute('aria-expanded') !== 'true'
  // On first load the title sits above the index. Make room for the entire
  // dropdown before opening it, including on short landscape displays.
  if (open && menu.getBoundingClientRect().top > header.getBoundingClientRect().bottom + 1)
    menu.scrollIntoView({ block: 'start', behavior: 'instant' })
  toggle.setAttribute('aria-expanded', open)
})
document.addEventListener('click', (event) => {
  if (!toggle.contains(event.target)) collapse()
})
document.addEventListener('focusin', (event) => {
  if (!menu.contains(event.target)) collapse()
})
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
    collapse()
    toggle.focus()
  }
})
narrow.addEventListener('change', adapt)
adapt()
