import { describe, expect, it, vi } from 'vitest'
import { spawnSync } from 'node:child_process'
import {
  parseDecisionFeedPollOptions,
  pollDecisionFeeds,
} from '../../../../scripts/decision-feed-poll'

const args = ['--organization-id', '10000000-0000-4000-8000-000000000001', '--ticks', '4']
const options = () => parseDecisionFeedPollOptions(args, 'secret-fixture-token')
const response = (status: string) => Response.json({ status, syntheticDependency: true })
describe('제한된 로컬 자동 수집 호출기', () => {
  it('설치된 tsx 명령으로 시작하고 잘못된 설정에서 네트워크 호출 전에 종료한다', () => {
    const result = spawnSync(
      process.execPath,
      [
        '--import',
        'tsx',
        'scripts/decision-feed-poll.ts',
        '--origin',
        'https://example.invalid',
        ...args,
      ],
      {
        encoding: 'utf8',
        env: { ...process.env, ENTERPRISE_DEMO_SESSION_TOKEN: '' },
        timeout: 10000,
      },
    )
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('로컬 자동 수집 설정을 확인하세요.')
    expect(result.stderr).not.toContain('Transform failed')
  })
  it('외부 주소·URL 자격증명·범위 밖 횟수·토큰 개행을 거부한다', () => {
    for (const origin of [
      'https://example.com',
      'http://localhost.evil',
      'http://user:password@127.0.0.1',
      'http://127.0.0.1/private',
    ])
      expect(() => parseDecisionFeedPollOptions([...args, '--origin', origin], 'token')).toThrow()
    for (const ticks of ['0', '1001', '1.5'])
      expect(() =>
        parseDecisionFeedPollOptions(['--organization-id', args[1]!, '--ticks', ticks], 'token'),
      ).toThrow()
    expect(() => parseDecisionFeedPollOptions(args, 'token\n')).toThrow()
  })
  it('매 주기 POST를 직렬 호출하고 요청 본문에 원천 값이나 시점을 요구하지 않는다', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response('processed')),
      delay = vi.fn(async () => {}),
      report = vi.fn()
    // 응답 본문은 한 번만 읽을 수 있으므로 호출마다 새 응답을 반환합니다.
    fetcher.mockImplementation(async () => response('processed'))
    expect(await pollDecisionFeeds(options(), { fetch: fetcher, wait: delay, report })).toEqual({
      ticks: 4,
      reason: 'tick_limit',
    })
    expect(delay).toHaveBeenCalledTimes(3)
    expect(fetcher.mock.calls[0]![1]).toMatchObject({
      method: 'POST',
      redirect: 'error',
      body: '{"dataMode":"demo"}',
      headers: { Authorization: 'Bearer secret-fixture-token' },
    })
    expect(JSON.stringify(report.mock.calls)).not.toContain('secret-fixture-token')
  })
  it('권한·설정 거부는 즉시 중단하고 원문 오류를 출력하지 않는다', async () => {
    const fetcher = vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response('private detail', { status: 403 })),
      report = vi.fn(),
      delay = vi.fn(async () => {})
    expect(await pollDecisionFeeds(options(), { fetch: fetcher, report, wait: delay })).toEqual({
      ticks: 1,
      reason: 'request_rejected',
    })
    expect(delay).not.toHaveBeenCalled()
    expect(JSON.stringify(report.mock.calls)).not.toContain('private detail')
  })
  it('전송·서버 오류는 세 번으로 제한하고 성공한 응답 뒤 오류 횟수를 초기화한다', async () => {
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new Error('private token')),
      report = vi.fn(),
      delay = vi.fn(async () => {})
    expect(await pollDecisionFeeds(options(), { fetch: fetcher, report, wait: delay })).toEqual({
      ticks: 3,
      reason: 'transport_errors',
    })
    expect(JSON.stringify(report.mock.calls)).not.toContain('private token')
    fetcher
      .mockReset()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(response('waiting'))
      .mockResolvedValueOnce(new Response(null, { status: 409 }))
      .mockResolvedValueOnce(response('processed'))
    expect(await pollDecisionFeeds(options(), { fetch: fetcher, report, wait: delay })).toEqual({
      ticks: 4,
      reason: 'tick_limit',
    })
  })
  it('합성 여부 없는 응답을 정상 처리하지 않고 소진·영구 오류·유효 구간 종료를 중단한다', async () => {
    for (const status of ['exhausted', 'blocked', 'outside_window']) {
      const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => response(status))
      expect(
        await pollDecisionFeeds(options(), {
          fetch: fetcher,
          report: () => {},
          wait: async () => {},
        }),
      ).toEqual({ ticks: 1, reason: status })
    }
    expect(
      await pollDecisionFeeds(options(), {
        fetch: async () => Response.json({ status: 'processed' }),
        report: () => {},
        wait: async () => {},
      }),
    ).toEqual({ ticks: 3, reason: 'transport_errors' })
  })
})
