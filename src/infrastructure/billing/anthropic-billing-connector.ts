import 'server-only'
import type {
  BillingApiConnector,
  BillingApiPage,
  BillingApiRequest,
} from '@/application/platform/ports/billing-connections'
import type { RawBillingRow } from '@/application/platform/ports/billing-file-parser'
import { SourceConnectorError } from '@/application/platform/ports/source-connector'
import {
  amountText,
  arrayOf,
  billingPage,
  billingRow,
  countText,
  dateOfTimestamp,
  decimalText,
  getBillingJson,
  optionalText,
  recordOf,
  requireBillingKey,
  structureChanged,
  type BillingApiAdapterOptions,
} from './billing-api-support'

const ORIGIN = 'https://api.anthropic.com'
const COST_PATH = '/v1/organizations/cost_report'
const USAGE_PATH = '/v1/organizations/usage_report/messages'
const API_VERSION = '2023-06-01'
/** Admin API는 조직 관리자 키(sk-ant-admin)만 허용한다. workspace API 키는 요청하기 전에 거부한다. */
const ADMIN_KEY_PREFIX = 'sk-ant-admin'
/** Anthropic이 지원하는 그룹 차원이다. 연결이 허용한 차원 중 이 목록에 있는 차원만 요청한다. */
const COST_GROUPS = ['workspace_id', 'description']
const USAGE_GROUPS = ['workspace_id', 'model', 'service_tier', 'api_key_id', 'context_window']
/** 1쪽의 최대 bucket 수다(일별 최대 31). */
const BUCKET_LIMIT = 31
/** 기본 workspace는 공급업체가 null로 반환하므로, workspace로 묶은 요청에서는 이 값으로 기록한다. */
const DEFAULT_WORKSPACE = 'default'

/**
 * 센트 단위 10진 문자열을 달러 단위로 바꾼다. 예를 들어 "123.45"는 "1.2345"다. 결과는 소수점 12자리로 반올림하고,
 * 숫자가 아니면 null이다.
 */
function centsToUnits(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const cents = decimalText(value)
  return cents === null ? null : amountText(`${cents}e-2`)
}

/**
 * 사용량 결과의 단위와 수량이다. Anthropic의 uncached_input_tokens는 캐시 읽기·쓰기를 포함하지 않으므로, 입력 토큰을 두
 * 번 세지 않도록 공급업체의 구분을 그대로 기록한다. 요청 수는 제공하지 않는다.
 */
function usageUnits(result: Record<string, unknown>): readonly [string, string][] {
  const creation = recordOf(result.cache_creation ?? {}, 'result의 cache_creation')
  const tools = recordOf(result.server_tool_use ?? {}, 'result의 server_tool_use')
  const units: [string, string | null][] = [
    ['input_uncached_tokens', countText(result.uncached_input_tokens)],
    ['input_cached_tokens', countText(result.cache_read_input_tokens ?? '0')],
    ['cache_write_5m_tokens', countText(creation.ephemeral_5m_input_tokens ?? '0')],
    ['cache_write_1h_tokens', countText(creation.ephemeral_1h_input_tokens ?? '0')],
    ['output_tokens', countText(result.output_tokens)],
    ['web_search_requests', countText(tools.web_search_requests ?? '0')],
  ]
  if (units.some(([, quantity]) => quantity === null))
    throw structureChanged('사용량 결과의 토큰 수가 올바르지 않다.')
  return units as [string, string][]
}

/** 비용 결과의 제품 구분(비용 유형과 토큰 유형)이다. 예를 들어 tokens/uncached_input_tokens, web_search다. */
const costDimension = (result: Record<string, unknown>) =>
  [optionalText(result.cost_type), optionalText(result.token_type)].filter(Boolean).join('/')

/**
 * Anthropic Admin API의 비용 보고서(`/v1/organizations/cost_report`)와 messages 사용량 보고서
 * (`/v1/organizations/usage_report/messages`) 어댑터다(2C 7-7). 조직 관리자 키를 `x-api-key` 머리글로 보내고 일별
 * bucket을 요청한다. 비용 금액은 센트 단위 10진 문자열이므로 달러로 바꾸며, 비용 유형(토큰·웹 검색·코드 실행·세션)을
 * 차원으로 구분한다. 이 API는 Claude Console 조직의 API 사용 비용만 제공하므로, Claude 구독·Enterprise 좌석·Bedrock·
 * Vertex 비용으로 확대 해석하지 않는다.
 */
export class AnthropicBillingConnector implements BillingApiConnector {
  constructor(private readonly options: BillingApiAdapterOptions) {}

  async fetchPage(request: BillingApiRequest): Promise<BillingApiPage> {
    const key = requireBillingKey(this.options, request.alias)
    if (!key.startsWith(ADMIN_KEY_PREFIX))
      throw new SourceConnectorError(
        'SOURCE_ACCESS_DENIED',
        '비용 보고서는 조직 관리자 키로만 읽는다. workspace API 키 대신 Admin 키를 설정한다.',
        false,
      )
    const cost = request.recordKind === 'cost'
    const query = new URLSearchParams({
      starting_at: `${request.start}T00:00:00Z`,
      ending_at: `${request.end}T00:00:00Z`,
      bucket_width: '1d',
      limit: String(BUCKET_LIMIT),
    })
    const groups = request.dimensions.filter((dimension) =>
      (cost ? COST_GROUPS : USAGE_GROUPS).includes(dimension),
    )
    for (const group of groups) query.append('group_by[]', group)
    if (request.page !== null) query.set('page', request.page)
    const { response, body } = await getBillingJson(
      this.options,
      key,
      {
        origin: ORIGIN,
        path: cost ? COST_PATH : USAGE_PATH,
        credential: { header: 'x-api-key' },
        headers: { 'anthropic-version': API_VERSION },
      },
      query,
    )
    const byWorkspace = groups.includes('workspace_id')
    const rows: RawBillingRow[] = []
    for (const item of arrayOf(body.data, '응답의 data')) {
      const bucket = recordOf(item, 'bucket')
      const start = dateOfTimestamp(optionalText(bucket.starting_at))
      const end = dateOfTimestamp(optionalText(bucket.ending_at))
      if (start === '' || end === '')
        throw structureChanged('bucket의 기간이 RFC 3339 시각이 아니다.')
      const results = arrayOf(bucket.results, 'bucket의 results')
      const base = {
        externalAccountId: request.externalAccountId,
        periodStart: start,
        periodEnd: end,
        recordKind: request.recordKind,
      }
      if (results.length === 0) {
        rows.push(
          billingRow(
            rows.length + 1,
            cost
              ? {
                  ...base,
                  sourceRecordId: `${start}|empty`,
                  costKind: 'reported_cost',
                  component: 'charge',
                  amount: '0',
                  currency: 'USD',
                  dimension: 'empty_bucket',
                }
              : {
                  ...base,
                  sourceRecordId: `${start}|empty|input_uncached_tokens`,
                  quantity: '0',
                  unit: 'input_uncached_tokens',
                  dimension: 'empty_bucket',
                },
          ),
        )
        continue
      }
      for (const entry of results) {
        const result = recordOf(entry, 'result')
        const workspace =
          optionalText(result.workspace_id) || (byWorkspace ? DEFAULT_WORKSPACE : '')
        const model = optionalText(result.model)
        // 같은 bucket 안의 결과는 그룹 차원과 세부 구분의 조합으로 식별한다.
        const identity = [
          workspace,
          optionalText(result.description),
          model,
          optionalText(result.token_type),
          optionalText(result.cost_type),
          optionalText(result.service_tier),
          optionalText(result.context_window),
          optionalText(result.inference_geo),
          optionalText(result.api_key_id),
        ]
          .map((part) => part || '-')
          .join('|')
        if (cost) {
          const amount = centsToUnits(result.amount)
          if (amount === null || typeof result.currency !== 'string')
            throw structureChanged('비용 결과의 금액이 올바르지 않다.')
          rows.push(
            billingRow(rows.length + 1, {
              ...base,
              sourceRecordId: `${start}|${identity}`,
              costKind: 'reported_cost',
              component: amount.startsWith('-') ? 'credit' : 'charge',
              amount,
              currency: result.currency.toUpperCase(),
              workspaceId: workspace,
              modelId: model,
              dimension: costDimension(result),
              note: optionalText(result.description),
            }),
          )
        } else {
          for (const [unit, quantity] of usageUnits(result))
            rows.push(
              billingRow(rows.length + 1, {
                ...base,
                sourceRecordId: `${start}|${identity}|${unit}`,
                quantity,
                unit,
                workspaceId: workspace,
                modelId: model,
                dimension: optionalText(result.service_tier),
              }),
            )
        }
      }
    }
    return billingPage(response, body, rows)
  }
}
