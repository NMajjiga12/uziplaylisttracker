import {build} from 'esbuild'
import {copyFile} from 'node:fs/promises'

await build({
  entryPoints:['src/frontend/App.jsx'],
  bundle:true,
  minify:true,
  outdir:'dist/site',
  define:{'process.env.NODE_ENV':'"production"'}
})
await copyFile('public/index.html','dist/site/index.html')
