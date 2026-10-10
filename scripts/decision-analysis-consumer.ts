import { setTimeout as wait } from 'node:timers/promises'
import { parseDecisionFeedPollOptions } from './decision-feed-poll'

/** 기존 로컬 호출기의 loopback·유한 횟수·토큰 검사 계약을 그대로 사용합니다. */
export const parseDecisionAnalysisConsumerOptions = parseDecisionFeedPollOptions
export async function consumeDecisionAnalysisQueue(
  options: ReturnType<typeof parseDecisionAnalysisConsumerOptions>,
  deps: {
    readonly fetch: typeof fetch
    readonly wait: (ms: number) => Promise<unknown>
    readonly report: (value: { tick: number; status: string }) => void
  } = { fetch, wait, report: (value) => console.log(JSON.stringify(value)) },
) {
  let errors = 0
  let cursor: string | null = null
  const endpoint = `${options.origin}/api/organizations/${options.organizationId}/enterprise/analysis-jobs/tick`
  for (let tick = 1; tick <= options.ticks; tick++) {
    let status = 'retryable_error'
    try {
      const response = await deps.fetch(endpoint, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(30000),
        headers: {
          Origin: options.origin,
          Authorization: `Bearer ${options.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ dataMode: 'demo', ...(cursor === null ? {} : { cursor }) }),
      })
      if (!response.ok) {
        if (![409, 429].includes(response.status) && response.status < 500) {
          deps.report({ tick, status: 'request_rejected' })
          return { ticks: tick, reason: 'request_rejected' }
        }
      } else {
        const body: unknown = await response.json()
        const value =
          body !== null && typeof body === 'object' ? (body as Record<string, unknown>) : {}
        if (
          value.syntheticDependency !== true ||
          (value.cursor !== null &&
            (typeof value.cursor !== 'string' ||
              !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
                value.cursor,
              ))) ||
          !['idle', 'processed', 'blocked'].includes(String(value.status)) ||
          ['scanned', 'completed', 'pending', 'blocked', 'conflicts'].some(
            (key) => !Number.isSafeInteger(value[key]) || Number(value[key]) < 0,
          )
        )
          throw new Error('INVALID_CONSUMER_RESPONSE')
        status = String(value.status)
        cursor = value.cursor as string | null
      }
    } catch {
      status = 'retryable_error'
    }
    deps.report({ tick, status })
    errors = status === 'retryable_error' ? errors + 1 : 0
    if (errors >= 3) return { ticks: tick, reason: 'transport_errors' }
    if (tick < options.ticks) await deps.wait(options.intervalMs)
  }
  return { ticks: options.ticks, reason: 'tick_limit' }
}
async function main() {
  try {
    const result = await consumeDecisionAnalysisQueue(
      parseDecisionAnalysisConsumerOptions(
        process.argv.slice(2),
        process.env.ENTERPRISE_DEMO_SESSION_TOKEN,
      ),
    )
    console.log(JSON.stringify(result))
    if (result.reason !== 'tick_limit') process.exitCode = 1
  } catch {
    console.error(
      '로컬 분석 소비자의 origin·organization-id·ticks·interval-ms와 기존 ENTERPRISE_DEMO_SESSION_TOKEN을 확인하세요.',
    )
    process.exitCode = 1
  }
}
if (typeof require !== 'undefined' && require.main === module) void main()
