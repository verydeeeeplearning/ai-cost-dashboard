import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import type { CatalogSourceRecord } from '@/application/platform/ports/ingestion'
import sources from '@/infrastructure/ingestion/html/sources.json'
import { RegisteredSourceConnectors } from '@/infrastructure/ingestion/registered-source-connectors'

const fixtures: Record<string, string> = {
  'coreweave-pricing-page': 'coreweave',
  'nebius-pricing-page': 'nebius',
  'crusoe-pricing-page': 'crusoe',
  'digitalocean-gpu-pricing-page': 'digitalocean',
  'hyperstack-pricing-page': 'hyperstack',
  'hot-aisle-pricing-page': 'hotaisle',
  'runpod-pricing-page': 'runpod',
  'google-cloud-gpu-pricing-page': 'gcp-accelerator-optimized',
}
const lookup = async () => ['20.50.2.1']
const actual = new RegisteredSourceConnectors({
  env: {
    CRON_SECRET: 'local-fixture-token-only-0123456789',
    SCRAPLING_SERVICE_URL: process.argv[2],
  },
  lookup,
})
async function main() {
  let rows = 0
  for (const key of Object.keys(fixtures)) {
    assert.ok(Object.hasOwn(sources, key))
    const raw = readFileSync(`test/support/ingestion/gpu/${fixtures[key]}.html`)
    const source: CatalogSourceRecord = {
      id: key,
      kind: 'price',
      scope: { kind: 'public' },
      connectorType: key,
      parserVersion: 'fixture',
      enabled: true,
      autoPublish: false,
    }
    const expected = new RegisteredSourceConnectors({
      lookup,
      fetch: async () => new Response(raw, { headers: { 'content-type': 'text/html' } }),
    })
    const before = await expected.connectorFor(source)!.fetchPage(null)
    const after = await actual.connectorFor(source)!.fetchPage(null)
    assert.deepEqual(after.rows, before.rows)
    assert.deepEqual(after.skipped, before.skipped)
    assert.deepEqual(after.evidence.bytes, new Uint8Array(raw))
    assert.equal(after.evidence.sourceUrl, before.evidence.sourceUrl)
    rows += after.rows.length
  }
  process.stdout.write(JSON.stringify({ sources: Object.keys(fixtures).length, rows }))
}

void main()
