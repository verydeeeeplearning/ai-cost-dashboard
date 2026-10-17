import { beforeEach, expect, it } from 'vitest'
import { rememberServerRef, serverRef } from '@/app/enterprise/server/server-workspace-session'
const select = (caseKey = 'CS-B01', session = 'session-one', extra = '') =>
  history.replaceState(
    {},
    '',
    `/enterprise/presentation?organizationId=org&dataMode=demo&presentationSession=${session}&dataset=v1&presentationCase=${caseKey}${extra}`,
  )
beforeEach(() => {
  sessionStorage.clear()
  history.replaceState({}, '', '/')
})
it('같은 이름의 참조를 사례·세션별로 분리하고 URL로 같은 대상을 복원한다', () => {
  select()
  rememberServerRef('model', 'model-one')
  select('CS-B02')
  expect(serverRef('model')).toBeNull()
  rememberServerRef('model', 'model-two')
  select('CS-B01')
  expect(serverRef('model')).toBe('model-one')
  select('CS-B01', 'session-two')
  expect(serverRef('model')).toBeNull()
  select('CS-B01', 'session-one', '&model=explicit')
  expect(serverRef('model')).toBe('explicit')
})
it('시연 경로는 예전 단일 키를 묵시적으로 가져오지 않는다', () => {
  sessionStorage.setItem('enterprise-server-ref:model', 'legacy')
  select()
  expect(serverRef('model')).toBeNull()
})
it('불완전하거나 중복된 사례 문맥에서는 기존 참조를 사용하거나 저장하지 않는다', () => {
  history.replaceState({}, '', '/enterprise/presentation?presentationCase=CS-B01')
  expect(serverRef('model')).toBeNull()
  expect(() => rememberServerRef('model', 'value')).toThrow()
  select('CS-B01', 'session-one', '&presentationCase=CS-B02')
  expect(serverRef('model')).toBeNull()
})
it('기존 업무 화면의 dataMode query와 단일 저장 참조는 호환한다', () => {
  history.replaceState({}, '', '/enterprise/synthetic-server/screens/s05?dataMode=demo')
  rememberServerRef('model', 'legacy')
  history.replaceState({}, '', '/enterprise/synthetic-server/screens/s05?dataMode=demo')
  expect(serverRef('model')).toBe('legacy')
})
