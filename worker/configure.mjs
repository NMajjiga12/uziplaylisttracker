import {writeFileSync} from 'node:fs'

const [, , service, name = 'uzi-tracker'] = process.argv
if (!/^[a-zA-Z0-9_-]{8,80}$/.test(service || '') || !/^[a-z][a-z0-9-]{0,61}[a-z0-9]$/.test(name)) {
  console.error('Usage: node configure.mjs YOUR_VPC_SERVICE_ID [unique-worker-name]')
  process.exit(1)
}
const config = {
  name, main:'index.js', compatibility_date:'2026-03-01',
  workers_dev:true, preview_urls:false,
  assets:{directory:'../dist/site',binding:'ASSETS',run_worker_first:true},
  vpc_services:[{binding:'TRACKER',service_id:service}]
}
writeFileSync(new URL('wrangler.json',import.meta.url),JSON.stringify(config,null,2)+'\n')
console.log('Configured ' + name + '. Only deploy to a new name or your own tracker Worker.')
