import { describe, expect, it, vi } from 'vitest'
import {
  consumeDecisionAnalysisQueue,
  parseDecisionAnalysisConsumerOptions,
} from '../../../../scripts/decision-analysis-consumer'
const args = [
  '--organization-id',
  '00000000-0000-4000-8000-000000000201',
  '--ticks',
  '3',
  '--interval-ms',
  '1000',
]
const tick = (status: string) =>
  new Response(
    JSON.stringify({
      status,
      syntheticDependency: true,
      scanned: 0,
      completed: 0,
      pending: 0,
      blocked: 0,
      conflicts: 0,
      cursor: null,
    }),
  )
describe('로컬 분석 소비자의 유한 호출과 비밀 값 보호', () => {
  it('blocked 페이지의 cursor를 다음 tick에 보내며 금지 작업 뒤를 계속 확인한다', async () => {
    const cursor = '00000000-0000-4000-8000-000000000701'
    const send = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: 'blocked',
            syntheticDependency: true,
            scanned: 4,
            completed: 0,
            pending: 0,
            blocked: 4,
            conflicts: 0,
            cursor,
          }),
        ),
      )
      .mockResolvedValue(tick('idle'))
    await consumeDecisionAnalysisQueue(parseDecisionAnalysisConsumerOptions(args, 'token'), {
      fetch: send,
      wait: async () => undefined,
      report: () => undefined,
    })
    expect(send).toHaveBeenCalledTimes(3)
    expect(JSON.parse(send.mock.calls[1]![1]!.body as string)).toEqual({ dataMode: 'demo', cursor })
  })
  it('기존 loopback/UUID/유한 횟수 옵션 검사를 재사용한다', () => {
    expect(() =>
      parseDecisionAnalysisConsumerOptions(
        [...args, '--origin', 'https://external.invalid'],
        'token',
      ),
    ).toThrow()
    expect(() => parseDecisionAnalysisConsumerOptions(args, undefined)).toThrow()
  })
  it('idle도 다음 주기를 기다리며 POST tick만 보내고 토큰을 보고하지 않는다', async () => {
    const options = parseDecisionAnalysisConsumerOptions(args, 'synthetic-secret')
    const send = vi.fn<typeof fetch>(async () => tick('idle')),
      report = vi.fn(),
      wait = vi.fn(async () => undefined)
    expect(await consumeDecisionAnalysisQueue(options, { fetch: send, wait, report })).toEqual({
      ticks: 3,
      reason: 'tick_limit',
    })
    expect(send).toHaveBeenCalledTimes(3)
    expect(send.mock.calls[0]![0]).toContain('/analysis-jobs/tick')
    expect(send.mock.calls[0]![1]).toMatchObject({
      method: 'POST',
      redirect: 'error',
      body: JSON.stringify({ dataMode: 'demo' }),
    })
    expect(wait).toHaveBeenCalledTimes(2)
    expect(JSON.stringify(report.mock.calls)).not.toContain('synthetic-secret')
  })
  it('반복 전송 실패는 세 번으로 제한하고 인증 거부는 즉시 중단한다', async () => {
    const options = parseDecisionAnalysisConsumerOptions(args, 'token'),
      report = vi.fn(),
      wait = vi.fn(async () => undefined)
    const send = vi.fn<typeof fetch>(async () => new Response('{}', { status: 503 }))
    expect(
      (await consumeDecisionAnalysisQueue(options, { fetch: send, wait, report })).reason,
    ).toBe('transport_errors')
    expect(
      (
        await consumeDecisionAnalysisQueue(options, {
          fetch: async () => new Response('{}', { status: 403 }),
          wait,
          report,
        })
      ).ticks,
    ).toBe(1)
  })
})
