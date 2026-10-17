import { describe, expect, it, vi } from 'vitest'
import {
  ClaudeApiPublicReference,
  CLAUDE_API_REVISION_ID,
  prepareClaudeApiPublicSource,
} from '@/infrastructure/enterprise/claude-api-public-reference'
import {
  PublishedPublicEconomicRegistry,
  publishedPublicEconomicAttribution,
} from '@/infrastructure/enterprise/published-public-economic-registry'
import { assertPlainDecisionApiPrice } from '@/application/enterprise/plain-decision-api-price'

describe('캐시·배치의 고정 공개 가격 참조', () => {
  const bindings = { findSourceRevision: vi.fn(async () => null as string | null) }
  it('두 모델의 일반·캐시 TTL·배치14항목을 구분하고 원래 일반 가격 자료를 보존한다', async () => {
    const reader = new ClaudeApiPublicReference(bindings)
    const items = await reader.listFixedItems({
      kind: 'api_price',
      revisionId: CLAUDE_API_REVISION_ID,
      conditions: {},
      limit: 100,
    })
    expect(items).toHaveLength(14)
    expect(new Set(items.map((item) => item.itemId)).size).toBe(14)
    const filtered = await reader.listFixedItems({
      kind: 'api_price',
      revisionId: CLAUDE_API_REVISION_ID,
      conditions: {
        model: 'claude-haiku-4-5',
        dimension: 'cache_write',
        cacheTtlSeconds: '300',
        batch: 'false',
      },
      limit: 100,
    })
    expect(filtered).toHaveLength(1)
    const input = await reader.readInput(filtered[0]!)
    expect(input).toMatchObject({
      kind: 'api_price',
      price: {
        rate: '1.25',
        unitQuantity: '1000000',
        currency: 'USD',
        dimension: 'cache_write',
        conditions: { batch: false, cacheTtlSeconds: 300 },
        effectiveDateStatus: 'unknown',
      },
    })
    const batch = await reader.listFixedItems({
      kind: 'api_price',
      revisionId: CLAUDE_API_REVISION_ID,
      conditions: { model: 'claude-sonnet-4-6', dimension: 'output_token', batch: 'true' },
      limit: 100,
    })
    expect(await reader.readInput(batch[0]!)).toMatchObject({
      kind: 'api_price',
      price: { rate: '7.50', conditions: { batch: true } },
    })
    const registry = new PublishedPublicEconomicRegistry(bindings)
    const inventory = (await registry.list()).find((row) => row.kind === 'api_price')!
    expect(inventory.revisions.map((row) => row.revisionId)).toContain('gemini-api-2026-10-11')
    expect(inventory.revisions.map((row) => row.revisionId)).toContain(CLAUDE_API_REVISION_ID)
    expect(await registry.readInput(filtered[0]!)).toEqual(input)
  })
  it('등록 여부·정규화 지문을 대조하며 읽기 자체는 권리 허용이나 최신 적용을 만들지 않는다', async () => {
    const reader = new ClaudeApiPublicReference(bindings)
    const [item] = await reader.listFixedItems({
      kind: 'api_price',
      revisionId: CLAUDE_API_REVISION_ID,
      conditions: {},
      limit: 1,
    })
    expect((await reader.readFixed(item!))?.sourceRevisionId).toBeNull()
    await expect(
      reader.readInput({ ...item!, expectedNormalizedHash: '0'.repeat(64) }),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    const source = prepareClaudeApiPublicSource()
    expect(source.source.fields.sourceKind).toBe('official_price')
    expect(source.rights.permissions.redistribute).toBe('unconfirmed')
    expect(source.rights.permissions.process).toBe('allowed')
    expect(source.source.fields.sourceLocation).toBe(
      'https://platform.claude.com/docs/en/about-claude/pricing',
    )
  })
  it('일반 요금 소비자는 조건부 배치·캐시 단가를 일반 입력 가격으로 채택하지 않는다', async () => {
    const reader = new ClaudeApiPublicReference({
      findSourceRevision: async () => '11111111-1111-4111-8111-111111111111',
    })
    const items = await reader.listFixedItems({
      kind: 'api_price',
      revisionId: CLAUDE_API_REVISION_ID,
      conditions: {},
      limit: 100,
    })
    for (const item of items) {
      const input = (await reader.readInput(item))!
      if (input.kind !== 'api_price') throw new Error('API 가격 필요')
      if (
        input.price.dimension === 'cache_read' ||
        input.price.dimension === 'cache_write' ||
        input.price.conditions.batch
      )
        expect(() => assertPlainDecisionApiPrice(input.price)).toThrow()
      else expect(() => assertPlainDecisionApiPrice(input.price)).not.toThrow()
    }
    const metadata = (await reader.readFixed(items[0]!))!
    expect(publishedPublicEconomicAttribution(metadata)).toMatchObject({
      publisher: 'Anthropic',
      sourceLocation: metadata.sourceLocation,
      sourceRevisionId: '11111111-1111-4111-8111-111111111111',
      effectivePeriod: null,
    })
  })
})
