import { describe, expect, it } from 'vitest'
import { parseTcaScenarioInput } from '@/infrastructure/persistence/tca-scenario-schema'
import { FixedEnterprisePublicObservationReader } from '@/infrastructure/enterprise/fixed-public-observation-reader'
import { selectEnterprisePublicBenchmarkObservations } from '@/domain/enterprise/public-evidence-observation'
import { syntheticScenario } from '../../../support/application'
import { evaluateTca } from '@/application/tca/evaluate-tca'
import { readTcaPublicTailLatency } from '@/application/tca/public-tail-latency'
import { parseTcaResultDocument } from '@/infrastructure/persistence/tca-result-schema'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { fixture } from '../../domain/tca/ledger-fixture'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { benchmarkRowsSchema } from '@/infrastructure/ingestion/inferencex/inferencex-schema'
import { inferenceXTailLatencyRowOf } from '@/infrastructure/ingestion/inferencex/benchmark-rows'
import sample from '../../../../docs/design/tca-clustermax/evidence/benchmark-sample-observed.json'
import { evaluateArchivedTca as evaluate11aArchive } from '@/infrastructure/tca/archives/tca-11a0b9.mjs'
import { ARCHIVED_11A_TCA_ARTIFACT_HASH } from '@/infrastructure/tca/engine-artifact-registry'

const hasher = new Sha256Hasher()
const reader = new FixedEnterprisePublicObservationReader()
async function data() {
  const fixed = await reader.readFixed('inferencex-observed-2026-10-05')
  if (!fixed) throw new Error('고정 공개 자료')
  const target = { model: 'dsv4', inputTokens: 8192, outputTokens: 1024 }
  const row = selectEnterprisePublicBenchmarkObservations(fixed.rows, target).selected[0]!
  const request = {
    revisionId: fixed.revisionId,
    normalizedHash: fixed.normalizedHash,
    rowId: row.id,
    ...target,
    limits: {
      ttft: { value: '800', unit: 'ms' as const },
      itl: { value: '70', unit: 'ms' as const },
    },
  }
  const source = fixture()
  const boundary = { ...source.boundary, payloadHash: computeTcaRevisionHash(source.boundary) }
  const lines = source.ledger.lines.map((line) => ({
    ...line,
    payloadHash: computeTcaRevisionHash(line),
  }))
  const ledgerSource = { ...source.ledger, lines }
  const ledger = { ...ledgerSource, payloadHash: computeTcaRevisionHash(ledgerSource) }
  const input = parseTcaScenarioInput({
    ...syntheticScenario(),
    schemaVersion: 7,
    tca: {
      organizationId: boundary.organizationId,
      dataMode: boundary.dataMode,
      boundaryRevisionId: boundary.id,
      boundaryHash: boundary.payloadHash,
      ledgerRevisionId: ledger.id,
      ledgerHash: ledger.payloadHash,
      policyVersion: 'tca-recognition/1',
      outcomeDefinitionRevisionId: null,
      outcome: { status: 'unknown', reasonCode: 'OUTCOME_UNCONFIRMED' },
      publicTailLatency: request,
    },
  })
  return {
    input,
    boundary,
    ledger,
    publicTailLatency: await readTcaPublicTailLatency(reader, request),
    fixed,
    row,
  }
}

describe('TC 고정 공개 p99 소비', () => {
  it('11a 보관 실행 묶음은 Money를 자기 클래스에 복원하고 실제 고정 p99 문서 전체를 재현한다', async () => {
    const d = await data()
    const current = await evaluateTca(d, hasher)
    const inputManifest = {
      ...current.inputManifest,
      engineArtifactHash: ARCHIVED_11A_TCA_ARTIFACT_HASH,
    }
    const inputHash = await hasher.sha256Hex(canonicalJson(inputManifest))
    const fingerprint = await hasher.sha256Hex(
      canonicalJson({
        engineVersion: current.engineVersion,
        engineArtifactHash: ARCHIVED_11A_TCA_ARTIFACT_HASH,
        policyVersion: current.policyVersion,
        inputHash,
        resultHash: current.resultHash,
      }),
    )
    const expected = {
      ...current,
      inputManifest,
      inputHash,
      fingerprint,
      engineArtifactHash: ARCHIVED_11A_TCA_ARTIFACT_HASH,
    }
    expect(await evaluate11aArchive(d, hasher)).toEqual(expected)
    expect(parseTcaResultDocument(expected)).toEqual(expected)
  })
  it('공개 고정 표본의 같은 행·정규 해시·정확 단위 한도를 입력7에 보존한다', async () => {
    const fixed = await new FixedEnterprisePublicObservationReader().readFixed(
      'inferencex-observed-2026-10-05',
    )
    if (!fixed) throw new Error('실제 고정 공개 표본이 필요하다')
    const target = { model: 'dsv4', inputTokens: 8192, outputTokens: 1024 }
    const selected = selectEnterprisePublicBenchmarkObservations(fixed.rows, target)
    expect([selected.requestRows, selected.selectedRows, selected.excludedRows]).toEqual([
      154, 64, 90,
    ])
    const reference = {
      revisionId: fixed.revisionId,
      normalizedHash: fixed.normalizedHash,
      rowId: selected.selected[0]!.id,
      ...target,
      limits: { ttft: { value: '800', unit: 'ms' }, itl: { value: '70', unit: 'ms' } },
    }
    const input = parseTcaScenarioInput({
      ...syntheticScenario(),
      schemaVersion: 7,
      tca: {
        organizationId: '10000000-0000-4000-8000-000000000001',
        dataMode: 'demo',
        boundaryRevisionId: '10000000-0000-4000-8000-000000000002',
        boundaryHash: 'a'.repeat(64),
        ledgerRevisionId: '10000000-0000-4000-8000-000000000003',
        ledgerHash: 'b'.repeat(64),
        policyVersion: 'tca-recognition/1',
        outcomeDefinitionRevisionId: null,
        outcome: { status: 'unknown', reasonCode: 'OUTCOME_UNCONFIRMED' },
        publicTailLatency: reference,
      },
    })
    expect(input.tca).toHaveProperty('publicTailLatency', reference)
  })
  it('실제 단위 미기록 p99·공개 권리 미확인·원시행을 고정하고 공동 분모와 비용을 바꾸지 않는다', async () => {
    const d = await data()
    const document = await evaluateTca(d, hasher)
    const baseInput = { ...d.input, tca: { ...d.input.tca } }
    delete baseInput.tca.publicTailLatency
    const baseline = await evaluateTca(
      { ...d, input: baseInput, publicTailLatency: undefined },
      hasher,
    )
    expect(document.result.publicTailLatency).toMatchObject({
      scope: 'public_benchmark_configuration',
      source: { syntheticDependency: false, rights: 'unconfirmed', rawBytesHash: null },
      evaluation: {
        status: 'undetermined',
        checks: { ttft: { measured: null }, itl: { measured: null } },
      },
      jointSuccessRate: null,
      customerQualityConfirmed: false,
      publicationAllowed: false,
    })
    expect(document.result.total).toEqual(baseline.result.total)
    expect(document.result.unitCost).toEqual(baseline.result.unitCost)
    expect(document.result.outcome).toEqual(baseline.result.outcome)
    expect(document.result.publicTailLatency!.rawRowCanonicalJson).toBe(
      d.row.tailLatency!.rawRowCanonicalJson,
    )
    expect(document.inputManifest.publicTailLatency!.rawRow.hash).toBe(
      d.row.tailLatency!.rawRowHash,
    )
    expect(parseTcaResultDocument(document)).toEqual(document)
  })
  it('한도 개정은 새 입력·결과·지문을 만들고 과거 공개 기술 참고를 변경하지 않는다', async () => {
    const d = await data(),
      document = await evaluateTca(d, hasher),
      original = canonicalJson(document)
    const request = {
      ...d.input.tca.publicTailLatency!,
      limits: {
        ttft: { value: '1', unit: 's' as const },
        itl: { value: '0.08', unit: 's' as const },
      },
    }
    const changed = await evaluateTca(
      { ...d, input: { ...d.input, tca: { ...d.input.tca, publicTailLatency: request } } },
      hasher,
    )
    expect(changed.inputHash).not.toBe(document.inputHash)
    expect(changed.resultHash).not.toBe(document.resultHash)
    expect(changed.fingerprint).not.toBe(document.fingerprint)
    expect(canonicalJson(document)).toBe(original)
  })
  it('다른 모델·행·정규 hash와 미입수 source를 거부한다', async () => {
    const d = await data(),
      request = d.input.tca.publicTailLatency!
    await expect(
      readTcaPublicTailLatency(reader, { ...request, normalizedHash: 'a'.repeat(64) }),
    ).rejects.toMatchObject({ code: 'STALE_REVISION' })
    await expect(
      readTcaPublicTailLatency(reader, { ...request, rowId: 'not-selected' }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    await expect(
      readTcaPublicTailLatency(reader, { ...request, model: 'different' }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    await expect(evaluateTca({ ...d, publicTailLatency: undefined }, hasher)).rejects.toMatchObject(
      { code: 'VALIDATION_REQUIRED' },
    )
    await expect(
      evaluateTca(
        {
          ...d,
          publicTailLatency: {
            ...d.publicTailLatency,
            row: { ...d.row, tailLatency: { ...d.row.tailLatency!, rowId: 'mixed' } },
          },
        },
        hasher,
      ),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
  it('합성 명시 p99의 한도 변경은 violated→satisfied이며 합성 의존과 고객 품질 미확인을 유지한다', async () => {
    const d = await data()
    const raw = {
      ...sample.find((value) => String(value.id) === d.row.id)!,
      id: 'synthetic-tail-tca',
      metrics: { ...d.row.metrics, ttft_p99_ms: '900', itl_p99_us: '80000' },
    }
    const row = {
      ...d.row,
      id: raw.id,
      metrics: raw.metrics,
      tailLatency: inferenceXTailLatencyRowOf(benchmarkRowsSchema.parse([raw])[0]!),
    }
    const fixed = {
      ...d.fixed,
      syntheticDependency: true,
      rows: [row],
      normalizedHash: await hasher.sha256Hex(canonicalJson([raw])),
    }
    const request = {
      ...d.input.tca.publicTailLatency!,
      normalizedHash: fixed.normalizedHash,
      rowId: row.id,
    }
    const publicTailLatency = await readTcaPublicTailLatency(
      { readFixed: async () => fixed },
      request,
    )
    const evaluated = await evaluateTca(
      {
        ...d,
        publicTailLatency,
        input: { ...d.input, tca: { ...d.input.tca, publicTailLatency: request } },
      },
      hasher,
    )
    expect(evaluated.result.publicTailLatency!.evaluation.status).toBe('violated')
    const relaxed = {
      ...request,
      limits: {
        ttft: { value: '1', unit: 's' as const },
        itl: { value: '0.08', unit: 's' as const },
      },
    }
    const changed = await evaluateTca(
      {
        ...d,
        publicTailLatency,
        input: { ...d.input, tca: { ...d.input.tca, publicTailLatency: relaxed } },
      },
      hasher,
    )
    expect(changed.result.publicTailLatency!.evaluation.status).toBe('satisfied')
    expect(changed.result.syntheticDependency).toBe(true)
    expect(changed.result.publicTailLatency!.jointSuccessRate).toBeNull()
    expect(parseTcaResultDocument(changed)).toEqual(changed)
  })
  it('caller의 raw row·통과율·평균 대체·미등록 필드를 strict parser가 받지 않는다', async () => {
    const d = await data(),
      request = d.input.tca.publicTailLatency!
    for (const extra of [
      { jointSuccessRate: '1' },
      { rawRowCanonicalJson: '{}' },
      { rights: 'allowed' },
    ])
      expect(() =>
        parseTcaScenarioInput({
          ...d.input,
          tca: { ...d.input.tca, publicTailLatency: { ...request, ...extra } },
        }),
      ).toThrow()
    const document = await evaluateTca(d, hasher)
    expect(() =>
      parseTcaResultDocument({
        ...document,
        result: {
          ...document.result,
          publicTailLatency: { ...document.result.publicTailLatency, jointSuccessRate: '1' },
        },
      }),
    ).toThrow()
  })
})
