import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
const folder = 'src/infrastructure/import/archives/billing-csv-1'
const manifest = JSON.parse(await readFile(join(folder, 'manifest.json'), 'utf8'))
function canonical(v) {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`
  if (v !== null && typeof v === 'object')
    return `{${Object.keys(v)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`)
      .join(',')}}`
  return JSON.stringify(v)
}
const hash = (v) => createHash('sha256').update(v).digest('hex')
if (
  manifest.version !== 'billing-csv/1' ||
  manifest.files.length !== 3 ||
  manifest.files.some(
    (f) =>
      !['billing-csv-parser.ts', 'billing-file-parser.ts', 'csv-tokenizer.ts'].includes(f.path),
  ) ||
  hash(canonical(manifest.files)) !== manifest.artifactHash
)
  throw new Error('고정 billing parser manifest가 일치하지 않습니다.')
for (const file of manifest.files)
  if (hash(await readFile(join(folder, file.path))) !== file.sha256)
    throw new Error(`고정 billing parser가 변경되었습니다: ${file.path}`)
console.log(`billing-csv/1 고정 3개 source와 artifact hash 일치: ${manifest.artifactHash}`)
