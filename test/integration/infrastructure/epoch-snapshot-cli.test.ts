import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, realpathSync, writeFileSync } from 'node:fs'
import { join, sep } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('형식 2 Epoch 파일 생성 CLI', () => {
  it('저장한 ZIP과 고정 대응으로 생성하고 같은 경로의 기존 파일은 덮어쓰지 않는다', () => {
    const cache = join(process.cwd(), 'node_modules', '.cache')
    mkdirSync(cache, { recursive: true })
    const directory = mkdtempSync(join(cache, 'epoch-cli-'))
    try {
      const sourceId = '10000000-0000-4000-8000-000000000001'
      const mapping = join(directory, 'mapping.json'),
        output = join(directory, 'snapshot.json')
      writeFileSync(
        mapping,
        JSON.stringify({
          schemaVersion: 2,
          sourceId,
          scope: { kind: 'public' },
          parserVersion: 'epoch-model-performance/1',
          mappings: [
            {
              sourceId,
              providerModelId: 'Kimi K2.5',
              channel: 'epoch',
              region: null,
              modelId: 'kimi-k2-5',
              modelRevisionId: '20000000-0000-4000-8000-000000000001',
              aliasId: '30000000-0000-4000-8000-000000000001',
            },
          ],
        }),
      )
      const run = () =>
        spawnSync(
          process.execPath,
          [
            'node_modules/tsx/dist/cli.mjs',
            'scripts/model-performance-snapshot.ts',
            '--mapping',
            mapping,
            '--archive',
            'test/support/epoch/benchmark-data-sample.zip',
            '--output',
            output,
          ],
          { encoding: 'utf8', windowsHide: true, timeout: 10_000 },
        )
      const first = run()
      expect(first.status, first.stderr).toBe(0)
      const bytes = readFileSync(output)
      expect(JSON.parse(bytes.toString())).toMatchObject({
        schemaVersion: 2,
        snapshotId: expect.stringMatching(/^mperf-epoch-[a-f0-9]{64}$/),
      })
      expect(run().status).toBe(1)
      expect(readFileSync(output)).toEqual(bytes)
    } finally {
      const root = realpathSync(cache),
        target = realpathSync(directory)
      if (!target.startsWith(root + sep))
        throw new Error('CLI 시험 경로가 캐시 디렉터리 밖에 있다.')
      rmSync(target, { recursive: true, force: true })
    }
    // 별도 Node 프로세스 2개를 실행하므로 부하가 있는 전체 검사에서도 각각의 실행 제한을 보장한다.
  }, 25_000)
})
