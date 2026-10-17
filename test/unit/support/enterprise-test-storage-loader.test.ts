import { execFile } from 'node:child_process'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { promisify } from 'node:util'
import { expect, it } from 'vitest'
import { enterpriseTestArtifactDirectory } from '../../support/enterprise-test-storage'

const execute = promisify(execFile)

it('저장 보호 유틸을 실제 Playwright CommonJS 시험 수집 경로에서도 가져온다', async () => {
  const output = enterpriseTestArtifactDirectory('storage-loader-list')
  const cli = createRequire(resolve('package.json')).resolve('@playwright/test/cli')
  const { stdout } = await execute(
    process.execPath,
    [
      cli,
      'test',
      'native-zoom.spec.ts',
      '--list',
      '--config',
      'test/support/enterprise-ui-v6v7-playwright.config.ts',
      '--reporter=list',
      '--output',
      resolve(output, 'browser'),
    ],
    {
      cwd: process.cwd(),
      windowsHide: true,
      timeout: 30_000,
      maxBuffer: 64 * 1024,
      encoding: 'utf8',
      env: {
        ...process.env,
        ENTERPRISE_UI_RUN_ROOT: output,
        ENTERPRISE_UI_REPAIR_OUTPUT: output,
        ENTERPRISE_UI_SERVER_PORT: '3317',
        ENTERPRISE_UI_NEXT_HTTP: 'false',
        ENTERPRISE_UI_SERVER_HOSTNAME: '127.0.0.1',
      },
    },
  )
  expect(stdout).toContain('native-zoom.spec.ts')
  expect(stdout).toMatch(/Total: [1-9]\d* tests?/u)
}, 35_000)
