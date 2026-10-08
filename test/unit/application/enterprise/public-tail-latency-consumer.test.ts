import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { ReviewEnterprisePublicObservations } from '@/application/enterprise/use-cases/review-public-observations'
import { FixedEnterprisePublicObservationReader } from '@/infrastructure/enterprise/fixed-public-observation-reader'
import { benchmarkRowsSchema } from '@/infrastructure/ingestion/inferencex/inferencex-schema'
import { inferenceXTailLatencyRowOf } from '@/infrastructure/ingestion/inferencex/benchmark-rows'
import { canonicalJson } from '@/application/mappers/canonical-json'
import sample from '../../../../docs/design/tca-clustermax/evidence/benchmark-sample-observed.json'

const reader = new FixedEnterprisePublicObservationReader()
const clock = { now: () => '2026-10-08T00:00:00Z' }
const target = { model: 'dsv4', inputTokens: 8192, outputTokens: 1024 }
const limits = {
  ttft: { value: '800', unit: 'ms' as const },
  itl: { value: '70', unit: 'ms' as const },
}
const revisionId = 'inferencex-observed-2026-10-05'

describe('공개 고정 행의 p99 일반 application 소비', () => {
  it('실제 154→64/90 표본의 단위 미확인 p99를 평균으로 대체하지 않고 각 행에 미확인을 남긴다', async () => {
    const result = await new ReviewEnterprisePublicObservations(reader, clock).execute(
      revisionId,
      target,
      limits,
    )
    expect(result.selection.selectedRows).toBe(64)
    expect(result.tailLatency!.rows).toHaveLength(64)
    expect(result.tailLatency!.jointSuccessRate).toBeNull()
    expect(result.tailLatency!.customerQualityConfirmed).toBe(false)
    for (const row of result.tailLatency!.rows) {
      expect(row.evaluation.status).toBe('undetermined')
      expect(row.evaluation.checks.ttft.measured).toBeNull()
      expect(row.evaluation.checks.itl.measured).toBeNull()
      const raw = sample.find((value) => String(value.id) === row.id)!
      expect(row.evaluation.row.rawRowHash).toBe(
        createHash('sha256').update(canonicalJson(raw)).digest('hex'),
      )
      expect(row.evaluation.row.rowId).toBe(row.id)
      expect(row.fixed.normalizedHash).toBe(result.fixed.normalizedHash)
      expect(row.rawRowHashVersion).toBe('inferencex-json-row/1')
    }
  })
  it('동일 합성 행의 900ms·80000us를 정확히 비교하고 두 지표의 원시 경로·조건·hash를 함께 전달한다', async () => {
    const original = await reader.readFixed(revisionId)
    const source = sample.find(
      (value) =>
        value.model === target.model &&
        value.isl === 8192 &&
        value.osl === 1024 &&
        value.metrics.power_valid === 1 &&
        value.metrics.power_metric_schema_version === 2,
    )!
    const syntheticRaw = {
      ...source,
      id: 'synthetic-tail-consumer',
      metrics: { ...source.metrics, ttft_p99_ms: '900', itl_p99_us: '80000' },
    }
    const parsed = benchmarkRowsSchema.parse([syntheticRaw])[0]!
    const fixed = {
      ...original!,
      syntheticDependency: true,
      sourceLocation: 'fixture:synthetic-tail-consumer',
      normalizedHash: createHash('sha256')
        .update(canonicalJson([syntheticRaw]))
        .digest('hex'),
      rows: [
        {
          ...original!.rows.find((value) => value.id === String(source.id))!,
          id: syntheticRaw.id,
          tailLatency: inferenceXTailLatencyRowOf(parsed),
        },
      ],
    }
    const useCase = new ReviewEnterprisePublicObservations({ readFixed: async () => fixed }, clock)
    const result = await useCase.execute(revisionId, target, limits)
    const row = result.tailLatency!.rows[0]!
    expect(row.evaluation.status).toBe('violated')
    expect(row.evaluation.checks.ttft).toMatchObject({
      status: 'violated',
      sourceField: '/metrics/ttft_p99_ms',
      measured: { value: '900', unit: 'ms', statistic: 'p99' },
    })
    expect(row.evaluation.checks.itl).toMatchObject({
      status: 'violated',
      sourceField: '/metrics/itl_p99_us',
      measured: { value: '80000', unit: 'us' },
    })
    expect(row.evaluation.checks.ttft.row).toEqual(row.evaluation.checks.itl.row)
    expect(row.conditions).toMatchObject({
      model: target.model,
      inputTokens: 8192,
      outputTokens: 1024,
      hardware: source.hardware,
    })
    expect(row.fixed.syntheticDependency).toBe(true)
    const relaxed = await useCase.execute(revisionId, target, {
      ttft: { value: '1', unit: 's' },
      itl: { value: '0.08', unit: 's' },
    })
    expect(relaxed.tailLatency!.rows[0]!.evaluation.status).toBe('satisfied')
    expect(relaxed.tailLatency!.jointSuccessRate).toBeNull()
  })
  it('다른 행의 tail 근거와 한도를 누락한 legacy 행을 안전한 판정으로 승격하지 않는다', async () => {
    const original = (await reader.readFixed(revisionId))!
    const selected = original.rows.find(
      (value) =>
        value.model === target.model &&
        value.isl === 8192 &&
        value.osl === 1024 &&
        value.metrics.power_valid === 1 &&
        value.metrics.power_metric_schema_version === 2,
    )!
    const mixed = { ...original, rows: [{ ...selected, id: 'different-row' }] }
    await expect(
      new ReviewEnterprisePublicObservations({ readFixed: async () => mixed }, clock).execute(
        revisionId,
        target,
        limits,
      ),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    const legacy = { ...original, rows: [{ ...selected, tailLatency: undefined }] }
    await expect(
      new ReviewEnterprisePublicObservations({ readFixed: async () => legacy }, clock).execute(
        revisionId,
        target,
        limits,
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_REQUIRED' })
    expect(
      (
        await new ReviewEnterprisePublicObservations(
          { readFixed: async () => legacy },
          clock,
        ).execute(revisionId, target)
      ).tailLatency,
    ).toBeUndefined()
  })
})
