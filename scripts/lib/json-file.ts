import { stat, writeFile } from 'node:fs/promises'
import { format } from 'prettier'

/**
 * 값을 저장소의 Prettier 규칙(JSON, 줄 너비 100)으로 정리해 저장하고, 저장한 파일의 크기(바이트)를 반환한다. 스냅숏
 * 도구가 만든 파일이 `pnpm format:check`를 통과하도록 같은 규칙을 사용한다.
 */
export async function writeJsonFile(
  path: string,
  value: unknown,
  exclusive = false,
): Promise<number> {
  await writeFile(path, await format(JSON.stringify(value), { parser: 'json', printWidth: 100 }), {
    flag: exclusive ? 'wx' : 'w',
  })
  return (await stat(path)).size
}
