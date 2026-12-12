import { readFileSync } from 'node:fs'
import { marked } from 'marked'
import { renderTrialReport } from './src/site/TrialReport.js'

// Generate the web guide from the same flight manual that ships with the source.
function manual() {
  return {
    name: 'flight-manual',
    transformIndexHtml(html, context) {
      if (!context.filename.endsWith('manual/index.html')) return
      const md = readFileSync(new URL('./FLIGHT-MANUAL.md', import.meta.url), 'utf8')
      const anchors = []
      const body = marked
        .parse(md.slice(md.indexOf('## First flight')))
        .replace(/<h2>(.*?)<\/h2>/g, (_, text) => {
          const id = text.toLowerCase().replace(/[^a-z]+/g, '-')
          anchors.push('<a href="#' + id + '">' + text + '</a>')
          return '<h2 id="' + id + '">' + text + '</h2>'
        })
      return html.replace('<!--contents-->', anchors.join('')).replace('<!--manual-->', body)
    },
    handleHotUpdate({ file, server }) {
      if (file.endsWith('FLIGHT-MANUAL.md')) server.ws.send({ type: 'full-reload' })
    },
  }
}

export default {
  base: './',
  plugins: [manual(), { name: 'ship-trials', transformIndexHtml: renderTrialReport }],
  build: {
    rolldownOptions: {
      input: ['index.html', 'play/index.html', 'manual/index.html'],
      output: {
        codeSplitting: {
          groups: [
            { name: 'three-core', test: /three\.core/ },
            { name: 'three-renderer', test: /three\.module/ },
          ],
        },
      },
    },
  },
}
