import { describe, expect, it } from 'vitest'
import { fixture } from '../../domain/tca/ledger-fixture'
import {
  costBoundaryRevisionSchema,
  costLineRevisionSchema,
  costLedgerRevisionSchema,
  computeTcaRevisionHash,
  toTcaRevisionPayload,
} from '@/infrastructure/persistence/tca-ledger-schema'
import { unknownCost } from '@/domain/value-objects/cost-value'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { createHash } from 'node:crypto'
import { enterpriseRevisionHash } from '@/application/enterprise/revision-hash'

describe('TCA 저장 자료의 엄격 형식과 개정 해시', () => {
  it('Decimal·Money를 10진 문자열로 왕복하고 미산정 부분합을 보존한다', () => {
    const { boundary, ledger } = fixture()
    const source = ledger.lines[0]!
    const line = {
      ...source,
      originalAmount: unknownCost(
        'MISSING',
        ['amount'],
        source.originalAmount.status === 'calculated' ? source.originalAmount.value : undefined,
      ),
    }
    const payload = toTcaRevisionPayload(line)
    expect(costLineRevisionSchema.parse(JSON.parse(JSON.stringify(payload)))).toEqual(line)
    expect(costBoundaryRevisionSchema.parse(boundary)).toEqual(boundary)
    expect(
      costLedgerRevisionSchema.parse(
        toTcaRevisionPayload({ ...ledger, lines: [line, ...ledger.lines.slice(1)] }),
      ).lines[0],
    ).toEqual(line)
  })
  it('추가 필드·위조 형식·합성 의존 누락을 저장 자료에 채택하지 않는다', () => {
    const { ledger } = fixture(),
      line = ledger.lines[0]!
    for (const change of [
      { secret: 1 },
      { originalAmount: { status: 'calculated', value: { amount: 1, currency: 'KRW' } } },
      { provenance: { sourceKind: 'synthetic_fixture', syntheticDependency: false } },
    ])
      expect(() =>
        costLineRevisionSchema.parse({ ...toTcaRevisionPayload(line), ...change }),
      ).toThrow()
  })
  it('payloadHash만 제외한 전체 typed payload와 배열 순서를 해시에 반영한다', async () => {
    const { boundary, ledger } = fixture(),
      payload = toTcaRevisionPayload(ledger)
    const rest = Object.fromEntries(
      Object.entries(payload).filter(([key]) => key !== 'payloadHash'),
    )
    expect(computeTcaRevisionHash(ledger)).toBe(
      createHash('sha256').update(canonicalJson(rest)).digest('hex'),
    )
    const hasher = {
      sha256Hex: async (value: string) => createHash('sha256').update(value).digest('hex'),
    }
    for (const value of [boundary, ledger.lines[0]!, ledger])
      expect(await enterpriseRevisionHash(value, hasher)).toBe(computeTcaRevisionHash(value))
    expect(computeTcaRevisionHash({ ...ledger, payloadHash: 'f'.repeat(64) })).toBe(
      computeTcaRevisionHash(ledger),
    )
    expect(computeTcaRevisionHash({ ...ledger, lines: [...ledger.lines].reverse() })).not.toBe(
      computeTcaRevisionHash(ledger),
    )
  })
})
