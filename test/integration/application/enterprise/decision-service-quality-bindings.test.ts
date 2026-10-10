import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { DecisionServiceQualityBindings } from '@/application/enterprise/use-cases/decision-service-quality-bindings'
import { HydrateDecisionServiceQuality } from '@/application/enterprise/use-cases/hydrate-decision-service-quality'
import { decisionServiceQualityBindingCodec } from '@/infrastructure/persistence/decision-service-quality-binding-schema'
import { createDecisionQualityBrowserFixture } from '../../../support/decision-workspace-browser-fixture'
import { ORG_ID, USER_ID, SECOND_ORG_ID } from '../../../support/platform-db'

describe('명시적 고정 품질 정책의 실제 SQL 등록·철회', () => {
  let f: Awaited<ReturnType<typeof createDecisionQualityBrowserFixture>>
  let policies: DecisionServiceQualityBindings
  let reader: HydrateDecisionServiceQuality
  beforeAll(async () => {
    f = await createDecisionQualityBrowserFixture()
    policies = new DecisionServiceQualityBindings({
      ...f.deps,
      codec: decisionServiceQualityBindingCodec,
    })
    reader = new HydrateDecisionServiceQuality({ ...f.deps, workflowReader: f.decisions })
  })
  afterAll(async () => {
    await f?.close()
  })
  const fields = () => ({
    serviceRevisionId: f.qualitySetup.service.revision.id,
    definitionKey: 'service-completion/v1',
    definitionRevisionId: f.qualitySetup.definition.id,
    requirementRevisionId: f.qualitySetup.requirement.id,
    reason: '같은 합성 상담 요청의 공동 품질 정의를 명시적으로 연결합니다.',
  })
  const counts = async () =>
    (
      await f.f.database.client.query<{ bindings: number; states: number; audits: number }>(
        'select (select count(*)::int from enterprise_service_quality_bindings) bindings,(select count(*)::int from enterprise_service_quality_binding_states) states,(select count(*)::int from audit_events) audits',
      )
    ).rows[0]
  it('G05 모델 없이 고정 기준안 품질을 자동 조회하고 읽기는 저장하지 않습니다', async () => {
    const before = await counts()
    expect(
      await f.unitOfWork.readSnapshot((tx) =>
        tx.analysisModels!.getByEvaluation(f.bootstrap.scope, f.bootstrap.evaluationRunId),
      ),
    ).toBeNull()
    const value = await reader.execute(f.context, f.bootstrap)
    expect(value.result.value).toBe('0.93')
    expect(value.sourceBasis?.state).toBe('active')
    expect(value.sourceBasis?.bindingRevisionId).toBe(f.qualitySetup.qualityRegistration.binding.id)
    expect(value.result.manifest.binding?.definitionRevisionId).toBe(f.qualitySetup.definition.id)
    expect(await counts()).toEqual(before)
  })
  it('같은 등록은 재사용하고 본문을 수정하거나 customer 쓰기를 활성화하지 않습니다', async () => {
    const before = await counts()
    const repeated = await policies.register(f.context, {
      scope: f.bootstrap.scope,
      fields: fields(),
    })
    expect(repeated.binding.id).toBe(f.qualitySetup.qualityRegistration.binding.id)
    expect(await counts()).toEqual(before)
    await expect(
      policies.register(f.context, {
        scope: f.bootstrap.scope,
        fields: { ...fields(), reason: '정책 본문 수정' },
      }),
    ).rejects.toMatchObject({ code: 'REVISION_CONFLICT' })
    await expect(
      policies.register(f.context, {
        scope: { ...f.bootstrap.scope, dataMode: 'customer' },
        fields: fields(),
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
    await expect(
      f.f.database.client.query(
        'update enterprise_service_quality_bindings set definition_key=$1 where id=$2',
        ['other-definition', repeated.binding.id],
      ),
    ).rejects.toThrow()
  })
  it('scope와 key를 추측해 다른 정책을 선택하지 않고 replay 권한검사는 0write입니다', async () => {
    const before = await counts()
    await f.unitOfWork.writeSnapshot((tx) =>
      policies.authorizeRegistrationReplay(
        f.context,
        { scope: f.bootstrap.scope, fields: fields() },
        tx,
      ),
    )
    expect(await counts()).toEqual(before)
    const lookup = { ...fields(), definitionKey: 'service-completion/v2' }
    expect(
      await f.unitOfWork.readSnapshot((tx) =>
        policies.readInSnapshot(f.context, f.bootstrap.scope, lookup, tx),
      ),
    ).toBeNull()
    expect(
      await f.unitOfWork.readSnapshot((tx) =>
        tx.qualityBindings!.findFixed(
          { organizationId: SECOND_ORG_ID, dataMode: 'demo' },
          fields(),
        ),
      ),
    ).toBeNull()
    expect(
      await f.unitOfWork.readSnapshot((tx) =>
        tx.qualityBindings!.findFixed({ organizationId: ORG_ID, dataMode: 'customer' }, fields()),
      ),
    ).toBeNull()
  })
  it('철회만 CAS로 추가하고 원래 workflow fingerprint를 바꾸지 않습니다', async () => {
    const original = await reader.execute(f.context, f.bootstrap),
      registered = f.qualitySetup.qualityRegistration
    const input = {
      scope: f.bootstrap.scope,
      bindingRevisionId: registered.binding.id,
      expectedStateRevisionId: registered.state.id,
      expectedGeneration: registered.state.revisionNo,
      reason: '합성 정책 검토로 철회합니다.',
    }
    const withdrawn = await policies.withdraw(f.context, input)
    expect(withdrawn.state.state).toBe('withdrawn')
    const value = await reader.execute(f.context, f.bootstrap)
    expect(value.result.value).toBeNull()
    expect(value.result.reasonCodes).toContain('QUALITY_POLICY_WITHDRAWN')
    expect(value.sourceBasis?.stateRevisionId).toBe(withdrawn.state.id)
    expect(value.sourceBasis?.fingerprint).not.toBe(original.sourceBasis?.fingerprint)
    expect(value.fixedSources.workflowFingerprint).toBe(original.fixedSources.workflowFingerprint)
    expect(
      await f.unitOfWork.readSnapshot((tx) =>
        policies.currentActive(f.context, registered.binding, tx),
      ),
    ).toBeNull()
    await expect(policies.withdraw(f.context, input)).rejects.toMatchObject({
      code: 'STALE_REVISION',
    })
    const before = await counts()
    await f.unitOfWork.writeSnapshot((tx) =>
      policies.authorizeWithdrawalReplay(f.context, input, tx),
    )
    expect(await counts()).toEqual(before)
    await expect(
      f.unitOfWork.writeSnapshot((tx) =>
        policies.authorizeRegistrationReplay(
          f.context,
          { scope: f.bootstrap.scope, fields: fields() },
          tx,
        ),
      ),
    ).rejects.toMatchObject({ code: 'STALE_REVISION' })
    expect(await counts()).toEqual(before)
    expect(
      (await policies.register(f.context, { scope: f.bootstrap.scope, fields: fields() })).state
        .state,
    ).toBe('withdrawn')
  })
  it('현재 권한을 회수하면 등록 근거와 철회한 품질도 읽거나 재전송하지 않습니다', async () => {
    await f.f.database.client.query(
      "update memberships set roles=ARRAY['viewer'] where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    await expect(reader.execute(f.context, f.bootstrap)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    await expect(
      f.unitOfWork.writeSnapshot((tx) =>
        policies.authorizeRegistrationReplay(
          f.context,
          { scope: f.bootstrap.scope, fields: fields() },
          tx,
        ),
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })
})
