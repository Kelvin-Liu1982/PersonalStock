import { build, stop } from 'esbuild-wasm'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { createServer } from 'node:http'

// Both entry points work over file:// without an API or asset server.
async function bundle(cssOnly = false) {
  const { outputFiles } = await build({
    entryPoints: ['src/main.tsx'],
    // Resolve the same CSS imports in order, without loading React, models or datasets.
    plugins: cssOnly ? [{
      name: 'styles-only',
      setup(ctx) {
        ctx.onResolve({filter: /.*/}, ({kind, path}) => {
          if (kind === 'import-statement' && !path.endsWith('.css')) return {external: true}
        })
      },
    }] : [],
    bundle: true,
    minify: true,
    write: false,
    outdir: 'dist',
    charset: 'utf8',
    target: 'es2020',
    define: { 'process.env.NODE_ENV': '"production"' },
  })
  const asset = (ext) => outputFiles.find((f) => f.path.endsWith(ext)).text
  if (cssOnly) return asset('.css')
  return (await readFile('index.html', 'utf8'))
    .replace('</head>', () => '<style>' + asset('.css') + '</style></head>')
    .replace(/<script type="module".*<\/script>/, () => '<script>' + asset('.js') + '</script>')
}

// Read-only CSS output for the workbench. Do not export data or replace either HTML file.
if (process.argv.includes('--css-only')) {
  try {
    process.stdout.write(await bundle(true))
  } finally {
    await stop()
  }
} else if (process.argv.includes('--dev') || process.argv.includes('--preview')) {
  const dev = process.argv.includes('--dev')
  const port = Number(process.env.PORT || (dev ? 5173 : 4173))
  createServer(async (req, res) => {
    if (!['/', '/index.html'].includes(req.url.split('?')[0])) return res.writeHead(404).end()
    try {
      const html = dev ? await bundle() : await readFile('dist/index.html')
      res
        .writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
        .end(html)
    } catch (error) {
      console.error(error)
      res.writeHead(500).end('Build failed')
    }
  }).listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port))
} else {
  const html = await bundle()
  await mkdir('dist', { recursive: true })
  for (const entry of ['dist/index.html', '../index.html']) await writeFile(entry, html)
  await stop()
}
