import { readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import prettier from 'prettier'

// 명시 소유 목록은 유지하고 Windows 명령줄 길이 제한만 피합니다.
const here = dirname(fileURLToPath(import.meta.url))
const files = JSON.parse(await readFile(resolve(here, 'owned-source-files.json'), 'utf8'))
let changed = 0
for (const relative of files) {
  const path = resolve(relative)
  const info = await prettier.getFileInfo(path, { ignorePath: '.prettierignore' })
  if (info.ignored) continue
  // Python runner도 소유 해시에 포함하지만 Prettier가 해석하지 않는 형식은 보존합니다.
  if (!info.inferredParser) continue
  const before = await readFile(path, 'utf8')
  const config = await prettier.resolveConfig(path)
  const after = await prettier.format(before, { ...config, filepath: path })
  if (before !== after) {
    await writeFile(path, after)
    changed++
  }
}
console.log(JSON.stringify({ files: files.length, changed, formatter: 'prettier' }))
