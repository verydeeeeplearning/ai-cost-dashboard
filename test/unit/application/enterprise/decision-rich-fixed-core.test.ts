import { expect, it } from 'vitest'
import { richFixedCore } from '../../../support/decision-rich-fixed-core'
it('같은 고정 job의 현재 시각·역할·상태는 비교하지 않고 고정 결과 변조는 발견합니다', () => {
  const first = {
    jobId: 'job',
    inputHash: 'hash',
    input: { evaluationRunId: 'run', fingerprint: 'fixed' },
    result: { payloadHash: 'receipt', output: { amount: '123.4567890123456789' } },
    generatedAt: 'old',
    roles: ['admin'],
    state: 'completed',
  }
  const later = { ...first, generatedAt: 'new', roles: [], state: 'revoked' }
  expect(richFixedCore('receipt', first)).toEqual(richFixedCore('receipt', later))
  expect(
    richFixedCore('receipt', { ...later, result: { ...first.result, output: { amount: '0' } } }),
  ).not.toEqual(richFixedCore('receipt', first))
  expect(richFixedCore('receipt', { ...later, inputHash: 'changed' })).not.toEqual(
    richFixedCore('receipt', first),
  )
})
it('누락된 고정 필드는 둘 다 undefined라는 이유로 같은 값으로 통과하지 않습니다', () => {
  expect(() => richFixedCore('receipt', { jobId: 'job' })).toThrow('고정 성능 필드')
  expect(() => richFixedCore('followup', { comparisons: { selected: null } })).toThrow()
})
it('고정 본문은 원본과 반환값의 이후 변조와 분리합니다', () => {
  const source = {
    jobId: 'job',
    inputHash: 'hash',
    input: { evaluationRunId: 'run' },
    result: { amount: '7' },
  }
  const before = richFixedCore('receipt', source)
  source.result.amount = '9'
  expect(before).toMatchObject({ result: { amount: '7' } })
})
