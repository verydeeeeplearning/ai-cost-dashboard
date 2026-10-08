import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { evaluateDecision } from '@/application/enterprise/use-cases/evaluate-decision'
import { canonicalJson } from '@/application/mappers/canonical-json'
import {
  alternativeRevisionSchema,
  serializeAlternativeRevision,
} from '@/infrastructure/persistence/decision-case-schema'
import {
  providerSupportCase,
  FIXED_PROVIDER_ENTRIES,
  SYNTHETIC_CALCULATOR_DEFAULT,
} from '../../../support/enterprise-evidence-provider-full-oracle'
import { createD4ProviderPublicFixture } from '../../../support/evidence-d4-provider-public'

/** GAP probes prove current model limits. RED assertions preserve the full expected behavior. */
describe('P01~P06 현재05범위의 전체 oracle 독립 조사', () => {
  let f: Awaited<ReturnType<typeof createD4ProviderPublicFixture>>
  beforeEach(async () => {
    // 원래 가격 파일과 catalog ID는 유지하며 양성 경로는 고정 capture·권리·적용 UUID를 요구한다.
    f = await createD4ProviderPublicFixture()
  })
  afterEach(async () => {
    await f?.database.close()
  })
  it('P01 실제 가격3상품으로 다른 대안을 영속화하되 공급상품/독립가격 개정 GAP를 드러낸다', async () => {
    const view = await f.create()
    expect(view.alternatives).toHaveLength(3)
    expect(new Set(view.alternatives.map((alternative) => alternative.id)).size).toBe(3)
    const saved = await f.decisions.read(f.context, {
      scope: f.scope,
      caseId: view.decisionCase.id,
    })
    expect(saved).toEqual(view)
    const tableNames = (
      await f.database.client.query<{ table_name: string }>(
        "select table_name from information_schema.tables where table_schema='public' and table_name like 'enterprise_%' order by table_name",
      )
    ).rows.map((row) => row.table_name)
    const offeringTables = tableNames.filter((name) => /provider|offering|assessment/.test(name))
    console.info(
      'P01_ACTUAL',
      canonicalJson({
        fixedPublicEntries: FIXED_PROVIDER_ENTRIES.map((entry) => ({
          id: entry.id,
          provider: entry.provider,
          region: entry.region,
          sku: entry.product,
          hourlyPerGpu: entry.hourlyPerGpu,
          sourceRef: entry.sourceRef,
        })),
        alternatives: view.alternatives,
        offeringTables,
      }),
    )
    expect(offeringTables).toEqual([])
    expect(
      saved.alternatives.every(
        (alternative) =>
          !('priceRevisionIds' in alternative) && !('providerOfferingRevisionId' in alternative),
      ),
    ).toBe(true)
    expect(
      saved.alternatives.every((alternative) => {
        const binding = f.publicProof.bindings.find(
          (candidate) => candidate.ref.revisionId === alternative.evidence[0]!.revisionId,
        )
        return (
          binding?.catalogId === 'gpu-prices-2026-10' &&
          binding.ref.applicabilityRevisionId ===
            alternative.evidence[0]!.applicabilityRevisionId &&
          alternative.assumptions.some(
            (assumption) =>
              assumption.field === 'publicPriceCatalogId' &&
              assumption.statement === binding.catalogId,
          )
        )
      }),
    ).toBe(true)
  })
  it('P02 GAP 실제 DB의 적용target 계약에는 공급상품이 없어 독립 평가/기술 적용을 연결할 수 없다', async () => {
    const rows = await f.database.client.query<{ definition: string }>(
      "select pg_get_constraintdef(oid) as definition from pg_constraint where conname='ck_evidence_applicability_target'",
    )
    expect(rows.rows).toHaveLength(1)
    console.info('P02_ACTUAL', canonicalJson(rows.rows))
    expect(rows.rows[0]!.definition).toContain('business_service')
    expect(rows.rows[0]!.definition).not.toContain('provider_offering')
    const alternative = providerSupportCase(['same-support', 'same-support']).alternatives[0]!
    const parsed = alternativeRevisionSchema.safeParse({
      ...serializeAlternativeRevision(alternative),
      assessmentApplicability: 'unknown',
      technicalMeasurementApplicability: 'exact',
    })
    expect(parsed.success).toBe(false)
    if (!parsed.success) {
      console.info('P02_STRICT_SCHEMA_ACTUAL', canonicalJson(parsed.error.issues))
      expect(parsed.error.issues.some((issue) => issue.code === 'unrecognized_keys')).toBe(true)
    }
  })
  it('P03 평가없는 실제 저장 공급대안은 0등급/자동순위가 없으나 provider assessment unknown 모델도 없다', async () => {
    const view = await f.create()
    const preview = await f.decisions.preview(f.context, {
      scope: f.scope,
      caseId: view.decisionCase.id,
      expectedCaseRevisionId: view.revision.id,
    })
    const results = preview.document.result.alternativeResults
    console.info('P03_ACTUAL', canonicalJson(results))
    expect(
      results.every((row) => !('grade' in row) && !('assessmentScore' in row) && !('rank' in row)),
    ).toBe(true)
    expect(
      results.every((row) => !('providerAssessment' in row) && !('assessmentStatus' in row)),
    ).toBe(true)
    expect(view.alternatives.every((alternative) => alternative.qualityRatio === null)).toBe(true)
  })
  it('P04 positive control 동일 지원조건이면 선언한 전체 TCA의 비교가 허용된다', async () => {
    const input = providerSupportCase([
      'business-hours-support included',
      'business-hours-support included',
    ])
    const doc = await evaluateDecision(input, f.deps.hasher)
    expect(doc.result.alternativeResults.every((row) => row.claimEligibility.fullTca)).toBe(true)
  })
  it('P04 RED 서로다른 지원포함 견적은 공통범위 확인 전에 완전 총액 비교를 허용하지 않는다', async () => {
    const input = providerSupportCase(['business-hours-support included', '24x7-support included'])
    const doc = await evaluateDecision(input, f.deps.hasher)
    console.info('P04_RED_ACTUAL', canonicalJson({ input, document: doc }))
    expect(
      doc.result.alternativeResults[1]!.claimEligibility.fullTca,
      '지원조건 business-hours vs 24x7 및 includedServiceIds가 다르면 fullTca를 허용하지 않아야 함',
    ).toBe(false)
    expect(doc.result.alternativeResults[1]!.claimEligibility.directCostComparison).toBe(false)
  })
  it('P05 positive control calculator 기본값은 hypothesis로만 저장되고 executed는 차단된다', async () => {
    const before = (
      await f.database.client.query('select id from enterprise_commercial_contract_revisions')
    ).rows.length
    const saved = await f.investments.reviseContract(f.context, {
      scope: f.scope,
      fields: { ...f.contractFields, status: 'hypothesis' },
    })
    expect(saved.revision.status).toBe('hypothesis')
    await expect(
      f.investments.reviseContract(f.context, {
        scope: f.scope,
        entityId: saved.identity.id,
        expectedRevisionId: saved.revision.id,
        expectedGeneration: 1,
        fields: { ...f.contractFields, status: 'executed', executedAt: f.time },
      }),
    ).rejects.toThrow()
    expect(
      (await f.database.client.query('select id from enterprise_commercial_contract_revisions'))
        .rows,
    ).toHaveLength(before + 1)
    expect(
      (await f.database.client.query('select id from enterprise_commercial_cash_events')).rows,
    ).toHaveLength(0)
  })
  it('P05 RED calculator 기본값만으로 customer형 공급자 견적 상태를 등록하지 않는다', async () => {
    const snapshot = async () =>
      (
        await f.database.client.query(
          `select
          (select count(*)::int from enterprise_commercial_contracts) identities,
          (select count(*)::int from enterprise_commercial_contract_revisions) revisions,
          (select count(*)::int from enterprise_commercial_source_refs) refs,
          (select count(*)::int from enterprise_commercial_cash_events) cash,
          (select count(*)::int from audit_events) audits`,
        )
      ).rows[0]
    const before = await snapshot()
    await expect(
      f.investments.reviseContract(f.context, {
        scope: f.scope,
        fields: { ...f.contractFields, status: 'quote' },
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    const after = await snapshot()
    console.info(
      'P05_RED_ACTUAL',
      canonicalJson({
        source: SYNTHETIC_CALCULATOR_DEFAULT,
        scope: f.scope,
        result: 'VALIDATION_FAILED',
        before,
        after,
      }),
    )
    expect(after).toEqual(before)
  })
  it('P06 GAP 실제 고정 실행/선택 manifest에는 공급업체 평가 개정 연결·가격개정·승인 기능이 없다', async () => {
    const view = await f.create()
    const command = {
      scope: f.scope,
      caseId: view.decisionCase.id,
      expectedCaseRevisionId: view.revision.id,
    }
    const preview = await f.decisions.preview(f.context, command)
    const evaluation = await f.decisions.freeze(f.context, {
      ...command,
      previewFingerprint: preview.previewFingerprint,
      logicalCommandId: randomUUID(),
    })
    const selection = await f.decisions.record(f.context, {
      ...command,
      logicalCommandId: randomUUID(),
      evaluationRunId: evaluation.id,
      expectedCurrentDecisionRecordId: null,
      selectionType: 'select',
      selectedAlternativeRevisionId: view.alternatives[0]!.id,
      reason: '합성 시연 선택; 실제 승인 아님',
      conditions: [],
    })
    const keys = Object.keys(evaluation.document.result.inputManifest)
    console.info(
      'P06_ACTUAL',
      canonicalJson({
        manifest: evaluation.document.result.inputManifest,
        evaluationId: evaluation.id,
        resultHash: evaluation.document.resultHash,
        fingerprint: evaluation.document.fingerprint,
        selection,
        alternativeKeys: Object.keys(view.alternatives[0]!),
      }),
    )
    expect(keys).not.toContain('operationalAssessmentRevisionIds')
    expect(keys).not.toContain('priceRevisionIds')
    expect(selection).not.toHaveProperty('approvalStatus')
    expect(
      (
        await f.decisions.readEvaluation(f.context, {
          scope: f.scope,
          caseId: view.decisionCase.id,
          evaluationRunId: evaluation.id,
        })
      ).document,
    ).toEqual(evaluation.document)
  })
})
