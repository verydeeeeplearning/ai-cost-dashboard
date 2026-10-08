import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

/** 합성 HTTP 응답·불변 저장 bytes만 기록한다. 인증 header·환경은 기록하지 않는다. */
export async function recordEvidence(name: string, value: unknown): Promise<void> {
  if (!/^[a-z0-9-]+$/.test(name)) throw new Error('고정 증거 이름 필요')
  const folder = resolve('.data/acceptance-numeric-decision/runtime')
  await mkdir(folder, { recursive: true })
  await writeFile(resolve(folder, name + '.json'), JSON.stringify(value, null, 2) + '\n', 'utf8')
}
