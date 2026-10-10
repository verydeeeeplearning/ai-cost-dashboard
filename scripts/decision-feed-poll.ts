import { parseArgs } from 'node:util'
import { setTimeout as wait } from 'node:timers/promises'

interface PollOptions {
  readonly origin: string
  readonly organizationId: string
  readonly ticks: number
  readonly intervalMs: number
  readonly token: string
}

export function parseDecisionFeedPollOptions(
  args: readonly string[],
  token: string | undefined,
): PollOptions {
  const { values } = parseArgs({
    args: [...args],
    options: {
      origin: { type: 'string', default: 'http://127.0.0.1:3000' },
      'organization-id': { type: 'string' },
      ticks: { type: 'string', default: '60' },
      'interval-ms': { type: 'string', default: '60000' },
    },
  })
  const url = new URL(values.origin!),
    organizationId = values['organization-id'] ?? '',
    ticks = Number(values.ticks),
    intervalMs = Number(values['interval-ms'])
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    !['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      organizationId,
    ) ||
    !Number.isSafeInteger(ticks) ||
    ticks < 1 ||
    ticks > 1000 ||
    !Number.isSafeInteger(intervalMs) ||
    intervalMs < 1000 ||
    intervalMs > 86400000 ||
    !token ||
    token.length > 8192 ||
    /\s/.test(token)
  )
    throw new Error('INVALID_LOCAL_POLL_OPTIONS')
  return {
    origin: url.origin,
    organizationId: organizationId.toLowerCase(),
    ticks,
    intervalMs,
    token,
  }
}

/** 운영 주소를 받지 않고, 기존 인증·권한·실행 lease를 통과하는 로컬 시연 호출기입니다. */
export async function pollDecisionFeeds(
  options: PollOptions,
  deps: {
    readonly fetch: typeof fetch
    readonly wait: (ms: number) => Promise<unknown>
    readonly report: (value: { tick: number; status: string }) => void
  } = { fetch, wait, report: (value) => console.log(JSON.stringify(value)) },
) {
  let errors = 0
  const endpoint = `${options.origin}/api/organizations/${options.organizationId}/enterprise/fact-feeds/sync-runs/tick`
  for (let tick = 1; tick <= options.ticks; tick++) {
    let status: string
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
        body: JSON.stringify({ dataMode: 'demo' }),
      })
      if (!response.ok) {
        if (response.status === 409 || response.status === 429 || response.status >= 500)
          status = 'retryable_error'
        else {
          deps.report({ tick, status: 'request_rejected' })
          return { ticks: tick, reason: 'request_rejected' }
        }
      } else {
        const body: unknown = await response.json()
        const value =
          body !== null && typeof body === 'object' ? (body as Record<string, unknown>) : {}
        if (
          value.syntheticDependency !== true ||
          !['processed', 'waiting', 'blocked', 'exhausted', 'outside_window'].includes(
            String(value.status),
          )
        )
          throw new Error('INVALID_TICK_RESPONSE')
        status = String(value.status)
      }
    } catch {
      status = 'retryable_error'
    }
    deps.report({ tick, status })
    errors = status === 'retryable_error' ? errors + 1 : 0
    if (errors >= 3 || ['blocked', 'exhausted', 'outside_window'].includes(status))
      return { ticks: tick, reason: errors >= 3 ? 'transport_errors' : status }
    if (tick < options.ticks) await deps.wait(options.intervalMs)
  }
  return { ticks: options.ticks, reason: 'tick_limit' }
}

async function main() {
  try {
    const result = await pollDecisionFeeds(
      parseDecisionFeedPollOptions(
        process.argv.slice(2),
        process.env.ENTERPRISE_DEMO_SESSION_TOKEN,
      ),
    )
    console.log(JSON.stringify(result))
    if (['transport_errors', 'request_rejected', 'blocked', 'exhausted'].includes(result.reason))
      process.exitCode = 1
  } catch {
    console.error(
      '로컬 자동 수집 설정을 확인하세요. origin·organization-id·ticks·interval-ms와 ENTERPRISE_DEMO_SESSION_TOKEN이 필요합니다.',
    )
    process.exitCode = 1
  }
}

if (typeof require !== 'undefined' && require.main === module) void main()
