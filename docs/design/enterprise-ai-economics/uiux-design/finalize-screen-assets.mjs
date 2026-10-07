import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const root = path.dirname(fileURLToPath(import.meta.url))
const cli = process.argv[2]
if (!cli || !fs.existsSync(cli)) throw new Error('Impeccable 실행 파일의 절대 경로가 필요합니다.')
const manifestPath = path.join(root, 'screens/manifest.json')
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
const result = []
for (const job of manifest.jobs) {
  const file = path.join(root, job.path)
  const sidecar = file + '.json'
  const meta = JSON.parse(fs.readFileSync(sidecar, 'utf8').replace(/^\uFEFF/, ''))
  if (!meta.prompt) throw new Error(`프롬프트가 없습니다: ${job.id}`)
  execFileSync(cli, ['embed-prompt', file, '--prompt', meta.prompt], {
    cwd: root,
    encoding: 'utf8',
    windowsHide: true,
  })
  const sha256 = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
  meta.reviewStatus = 'static_visual_reviewed'
  meta.browserValidation = 'not_run'
  meta.sha256 = sha256
  fs.writeFileSync(sidecar, JSON.stringify(meta, null, 2) + '\n')
  fs.writeFileSync(path.join(root, 'screens/prompts', job.id + '.txt'), meta.prompt + '\n')
  job.prompt = meta.prompt
  job.sha256 = sha256
  job.reviewStatus = meta.reviewStatus
  result.push({ id: job.id, path: job.path, sha256 })
}
manifest.status = 'static_design_reviewed'
manifest.browserValidation = 'not_run'
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
fs.writeFileSync(
  path.join(root, 'screens/asset-integrity.json'),
  JSON.stringify(
    {
      scope: 'static_design_only',
      imageCount: result.length,
      provenance: 'image_gen prompt embedded; source originals retained',
      assets: result,
    },
    null,
    2,
  ) + '\n',
)
console.log(JSON.stringify({ imageCount: result.length, promptsEmbedded: result.length }))
