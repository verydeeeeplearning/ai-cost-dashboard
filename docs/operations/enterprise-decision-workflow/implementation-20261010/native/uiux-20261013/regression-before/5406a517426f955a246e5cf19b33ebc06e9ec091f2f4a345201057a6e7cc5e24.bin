import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { resolve } from 'node:path'
import {
  enterpriseUiArtifactPath,
  enterpriseUiOrigin,
  enterpriseUiOutputRoot,
  enterpriseUiPort,
} from '../../support/enterprise-ui-runtime-paths'
beforeEach(() => {
  for (const name of [
    'ENTERPRISE_UI_RUN_ROOT',
    'ENTERPRISE_UI_SERVER_PORT',
    'ENTERPRISE_UI_REPAIR_OUTPUT',
    'ENTERPRISE_UI_OUTPUT_DIRECTORY',
  ])
    vi.stubEnv(name, undefined)
})
afterEach(() => vi.unstubAllEnvs())
it('env가 없으면 기존 포트·hostname·상대 출력 분류를 보존합니다', () => {
  expect(enterpriseUiPort(3192)).toBe(3192)
  expect(enterpriseUiOrigin(3184)).toBe('http://127.0.0.1:3184')
  expect(enterpriseUiOrigin(3193, 'localhost')).toBe('http://localhost:3193')
  expect(enterpriseUiArtifactPath('output/legacy/file.png')).toBe('output/legacy/file.png')
})
it('새 실행 포트를 사용하고 사용자 보존 포트는 fresh 실행에서 거절합니다', () => {
  vi.stubEnv('ENTERPRISE_UI_RUN_ROOT', '.data/e2e-runtime-unit')
  vi.stubEnv('ENTERPRISE_UI_SERVER_PORT', '3201')
  expect(enterpriseUiOrigin(3192, 'localhost')).toBe('http://localhost:3201')
  vi.stubEnv('ENTERPRISE_UI_SERVER_PORT', '3192')
  expect(() => enterpriseUiPort(3192)).toThrow('보존 포트')
  vi.stubEnv('ENTERPRISE_UI_SERVER_PORT', '3193')
  expect(() => enterpriseUiPort(3192)).toThrow('보존 포트')
  for (const value of ['0', '65536', '3201.5', 'bad']) {
    vi.stubEnv('ENTERPRISE_UI_SERVER_PORT', value)
    expect(() => enterpriseUiPort(3192)).toThrow()
  }
})
it('기존 출력 상대 분류를 새 root 밑에 보존하고 이미 같은 root의 경로는 중복 접두하지 않습니다', () => {
  vi.stubEnv('ENTERPRISE_UI_RUN_ROOT', '.data/e2e-runtime-unit')
  const expected = resolve('.data/e2e-runtime-unit/output/legacy/file.png')
  expect(enterpriseUiArtifactPath('output/legacy/file.png')).toBe(expected)
  expect(enterpriseUiArtifactPath(expected)).toBe(expected)
  expect(enterpriseUiArtifactPath('../../output/legacy/browser', 'output/legacy/browser')).toBe(
    resolve('.data/e2e-runtime-unit/output/legacy/browser'),
  )
})
it('기존 출력 override를 우선 사용하되 workspace 외부·root 이탈을 거절합니다', () => {
  vi.stubEnv('ENTERPRISE_UI_RUN_ROOT', '.data/e2e-runtime-unit')
  vi.stubEnv('ENTERPRISE_UI_REPAIR_OUTPUT', '.data/e2e-explicit-unit')
  expect(enterpriseUiOutputRoot('output/legacy')).toBe(resolve('.data/e2e-explicit-unit'))
  vi.stubEnv('ENTERPRISE_UI_REPAIR_OUTPUT', '../outside')
  expect(() => enterpriseUiOutputRoot('output/legacy')).toThrow('workspace')
  expect(() => enterpriseUiArtifactPath('../escape.png')).toThrow('실행 root')
  vi.stubEnv('ENTERPRISE_UI_RUN_ROOT', '../outside')
  expect(() => enterpriseUiArtifactPath('output/legacy')).toThrow('workspace')
})
