import 'server-only'
import type {
  BillingApiConnector,
  BillingApiPage,
  BillingApiRequest,
} from '@/application/platform/ports/billing-connections'
import type { RawBillingRow } from '@/application/platform/ports/billing-file-parser'
import { SourceConnectorError } from '@/application/platform/ports/source-connector'
import { SourceHttpClient } from '@/infrastructure/ingestion/http/source-http-client'
import {
  BILLING_KEY_ENV,
  arrayOf,
  billingHttpError,
  billingRow,
  countText,
  dateOfUnix,
  decimalText,
  optionalText,
  recordOf,
  structureChanged,
  unixOf,
  type BillingApiAdapterOptions,
} from './billing-api-support'

const ORIGIN = 'https://api.openai.com'
const COSTS_PATH = '/v1/organization/costs'
const USAGE_PATH = '/v1/organization/usage/completions'
/** OpenAI가 지원하는 그룹 차원이다. 연결이 허용한 차원 중 이 목록에 있는 차원만 요청한다. */
const COST_GROUPS = ['project_id', 'line_item']
const USAGE_GROUPS = ['project_id', 'model', 'batch']
/** 1쪽의 최대 bucket 수다. 동기화 기간(최대 31일)을 한 쪽에 담는다. */
const BUCKET_LIMIT = 31

/** 사용량 결과의 단위와 수량이다. 입력 토큰은 캐시 입력을 포함하므로, 캐시 입력을 뺀 값을 따로 기록한다. */
function usageUnits(result: Record<string, unknown>): readonly [string, string][] {
  const input = countText(result.input_tokens)
  const cached = countText(result.input_cached_tokens) ?? '0'
  const output = countText(result.output_tokens)
  const requests = countText(result.num_model_requests)
  if (input === null || output === null || requests === null || BigInt(cached) > BigInt(input))
    throw structureChanged('사용량 결과의 토큰 수가 올바르지 않다.')
  return [
    ['input_uncached_tokens', (BigInt(input) - BigInt(cached)).toString()],
    ['input_cached_tokens', cached],
    ['output_tokens', output],
    ['requests', requests],
  ]
}

/**
 * OpenAI 조직 비용(`/v1/organization/costs`)과 completions 사용량(`/v1/organization/usage/completions`) 어댑터다
 * (2C 7-6). 조직 관리자 키로 일별 bucket을 요청하고, 그룹 결과만 공통 실적 행으로 바꾼다. 최상위 합계는 요청하지 않으므로
 * 합계와 세부 행을 함께 합산하지 않는다. 결과가 없는 bucket은 공급업체가 밝힌 0원(또는 요청 0건) 행으로 기록해, 자료가
 * 없는 날과 구분한다. 비용 응답의 모델 차원이 없어도 사용량 비율로 비용을 배분하지 않는다.
 */
export class OpenAiBillingConnector implements BillingApiConnector {
  constructor(private readonly options: BillingApiAdapterOptions) {}

  async fetchPage(request: BillingApiRequest): Promise<BillingApiPage> {
    const key = this.options.credential(request.alias)
    if (key === null)
      throw new SourceConnectorError(
        'SOURCE_NOT_CONFIGURED',
        '청구 연결의 관리자 키가 서버에 설정되지 않았다.',
        false,
      )
    const cost = request.recordKind === 'cost'
    const path = cost ? COSTS_PATH : USAGE_PATH
    const client = new SourceHttpClient(
      {
        origin: ORIGIN,
        pathPrefixes: [path],
        credential: { header: 'authorization', scheme: 'Bearer', envVar: BILLING_KEY_ENV },
      },
      {
        env: { [BILLING_KEY_ENV]: key },
        ...(this.options.fetch === undefined ? {} : { fetch: this.options.fetch }),
        ...(this.options.lookup === undefined ? {} : { lookup: this.options.lookup }),
        ...(this.options.now === undefined ? {} : { now: this.options.now }),
      },
    )
    const query = new URLSearchParams({
      start_time: String(unixOf(request.start)),
      end_time: String(unixOf(request.end)),
      bucket_width: '1d',
      limit: String(BUCKET_LIMIT),
    })
    for (const group of request.dimensions.filter((dimension) =>
      (cost ? COST_GROUPS : USAGE_GROUPS).includes(dimension),
    ))
      query.append('group_by', group)
    if (request.page !== null) query.set('page', request.page)
    let fetched
    try {
      fetched = await client.getJson(`${ORIGIN}${path}?${query.toString()}`)
    } catch (error) {
      throw billingHttpError(error)
    }
    const body = recordOf(fetched.body, '응답')
    const buckets = arrayOf(body.data, '응답의 data')
    const rows: RawBillingRow[] = []
    for (const item of buckets) {
      const bucket = recordOf(item, 'bucket')
      if (typeof bucket.start_time !== 'object' || typeof bucket.end_time !== 'object')
        throw structureChanged('bucket의 기간이 숫자가 아니다.')
      const start = dateOfUnix(Number(String(bucket.start_time)))
      const end = dateOfUnix(Number(String(bucket.end_time)))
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
                  sourceRecordId: `${start}|empty|requests`,
                  quantity: '0',
                  unit: 'requests',
                  dimension: 'empty_bucket',
                },
          ),
        )
        continue
      }
      for (const entry of results) {
        const result = recordOf(entry, 'result')
        const project = optionalText(result.project_id)
        if (cost) {
          const amountRecord = recordOf(result.amount, 'result의 amount')
          const amount = decimalText(amountRecord.value)
          if (amount === null || typeof amountRecord.currency !== 'string')
            throw structureChanged('비용 결과의 금액이 올바르지 않다.')
          const lineItem = optionalText(result.line_item)
          rows.push(
            billingRow(rows.length + 1, {
              ...base,
              sourceRecordId: `${start}|${project || '-'}|${lineItem || '-'}`,
              costKind: 'reported_cost',
              component: amount.startsWith('-') ? 'credit' : 'charge',
              amount,
              currency: amountRecord.currency.toUpperCase(),
              externalProjectId: project,
              dimension: lineItem,
            }),
          )
        } else {
          const model = optionalText(result.model)
          const batch = result.batch === true ? 'batch' : result.batch === false ? 'standard' : ''
          for (const [unit, quantity] of usageUnits(result))
            rows.push(
              billingRow(rows.length + 1, {
                ...base,
                sourceRecordId: `${start}|${project || '-'}|${model || '-'}|${batch || '-'}|${unit}`,
                quantity,
                unit,
                externalProjectId: project,
                modelId: model,
                dimension: batch,
              }),
            )
        }
      }
    }
    const next =
      body.has_more === true && typeof body.next_page === 'string' ? body.next_page : null
    return {
      evidenceUrl: fetched.response.evidenceUrl,
      bytes: fetched.response.bytes,
      observedAt: fetched.response.observedAt,
      metadata: fetched.response.metadata,
      rows,
      nextPage: next,
    }
  }
}
