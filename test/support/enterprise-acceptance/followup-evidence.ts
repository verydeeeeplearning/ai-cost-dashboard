import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

/** 후속 합성·공개 golden 증거는 첫 검증 결과와 별도 경로에 보존한다. */
export async function recordFollowup(name: string, value: unknown): Promise<void> {
  if (!/^[a-z0-9-]+$/.test(name)) throw new Error('고정 증거 이름 필요')
  const folder = resolve('.data/acceptance-numeric-decision/followup/runtime')
  await mkdir(folder, { recursive: true })
  await writeFile(resolve(folder, name + '.json'), JSON.stringify(value, null, 2) + '\n', 'utf8')
}
