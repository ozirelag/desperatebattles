// A sparse foreground of cooling debris. The stationary key art never zooms or warps.
export function runEmbers(canvas) {
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const pen = canvas.getContext('2d')
  if (!pen) return
  let active,
    loop,
    last = 0
  const trail = Array.from({ length: 118 }, () => ({
    x: Math.random(),
    y: Math.random(),
    rate: 0.002 + Math.random() ** 3 * 0.043,
    offset: Math.random() * 9,
  }))
  function render(time) {
    loop = requestAnimationFrame(render)
    const dt = Math.min(0.1, (time - last) / 1000)
    if (dt < 0.03) return
    last = time
    const w = canvas.width,
      h = canvas.height
    pen.clearRect(0, 0, w, h)
    for (const mote of trail) {
      const { rate, offset } = mote
      mote.x = (mote.x + rate * dt) % 1
      mote.y = (1 + mote.y - rate * 0.58 * dt) % 1
      const x = mote.x * w,
        y = mote.y * h
      const strength = (0.38 + 0.33 * Math.sin(time * 0.0014 + offset)) * Math.sin(Math.PI * mote.y)
      const warm = mote.y > 0.53
      pen.globalAlpha = strength * (mote.x > 0.38 ? 1 : 0.4)
      pen.strokeStyle = warm ? '#ff8a32' : '#a2daf9'
      pen.lineWidth = rate * 28 + 0.65
      pen.beginPath()
      pen.moveTo(x, y)
      pen.lineTo(x + rate * w * 0.115, y - rate * w * 0.046)
      pen.stroke()
    }
  }
  function sync() {
    cancelAnimationFrame(loop)
    canvas.width = canvas.clientWidth
    canvas.height = canvas.clientHeight
    if (active && !motion.matches && !document.hidden) loop = requestAnimationFrame(render)
  }
  new ResizeObserver(sync).observe(canvas)
  new IntersectionObserver(([entry]) => {
    active = entry.isIntersecting
    sync()
  }).observe(canvas)
  motion.addEventListener('change', sync)
  document.addEventListener('visibilitychange', sync)
}
