import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { createDecisionFollowupSqlFixture } from '../../../support/decision-followup-sql'
import { callRoute } from '../../../support/http'
import { createSyntheticCompanySettingsRoutes } from '@/infrastructure/http/routes/enterprise-synthetic-company-settings-api'
import { createFixedSyntheticCompanyProfiles } from '@/infrastructure/enterprise/fixed-synthetic-company-profiles'
import { Observations } from '@/application/enterprise/use-cases/observations'
import { decisionMonitorPolicyHash } from '@/infrastructure/db/repositories/decision-monitor-store'
import type { DecisionMonitorSpecification } from '@/application/enterprise/dtos/decision-monitor-samples'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import {
  createSyntheticCompanyTemplateProfile,
  LEGACY_SYNTHETIC_COMPANY_PROFILE_KEY,
} from '@/infrastructure/enterprise/synthetic-company-template-profile'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { ManageSyntheticCommercialBinding } from '@/application/enterprise/use-cases/manage-synthetic-commercial-binding'
import { createSyntheticCompanyCommercialResolver } from '@/infrastructure/enterprise/synthetic-company-commercial-resolver'
import type { SyntheticCompanySettingsView } from '@/application/enterprise/dtos/synthetic-company-settings'

describe('합성 회사 설정의 정상 E02 저장과 복원', () => {
  let fixture: Awaited<ReturnType<typeof createDecisionFollowupSqlFixture>> | undefined
  afterEach(async () => {
    await fixture?.close()
  })
  it('명시 prepare만 저장하고 재시작·중복·충돌·감사 rollback·현재 권리를 대사합니다', async () => {
    fixture = await createDecisionFollowupSqlFixture({ monitorSamplesEnabled: true })
    const { f, unitOfWork, measurements, deps, costs } = fixture
    const c = f.getContext(),
      scope = f.scope
    const alternatives = await unitOfWork.readSnapshot((tx) =>
      tx.cases.listAlternativeRevisions(scope, f.caseRevision.id),
    )
    const apiAlternative = alternatives.find((a) => a.changeType === 'api')
    if (!apiAlternative) throw new Error('명시 API 대안이 필요합니다.')
    const selected = await f.decisions.record(c, {
      scope,
      caseId: f.caseId,
      expectedCaseRevisionId: f.caseRevision.id,
      logicalCommandId: randomUUID(),
      evaluationRunId: f.evaluationRunId,
      expectedCurrentDecisionRecordId: f.decision.id,
      selectionType: 'select',
      selectedAlternativeRevisionId: apiAlternative.id,
      reason: '합성 회사 API 설정을 명시적으로 선택합니다.',
      conditions: [],
    })
    const condition = await new Observations({ ...deps, unitOfWork }).revise(c, {
      scope,
      expectedRevisionId: null,
      expectedGeneration: 0,
      fields: {
        recordKind: 'review_condition',
        serviceId: f.serviceId,
        targetRevisionId: f.evaluationRunId,
        condition: {
          kind: 'metric',
          metric: 'cost_delta',
          unit: costs.actual.boundary.reportingCurrency,
          period: f.period,
          operator: 'gt',
          threshold: '0',
        },
      },
    })
    if (
      condition.revision.recordKind !== 'review_condition' ||
      condition.revision.condition.kind !== 'metric'
    )
      throw new Error('metric required')
    const draft: DecisionMonitorSpecification = {
      ...scope,
      id: randomUUID(),
      serviceId: f.serviceId,
      targetRevisionId: f.evaluationRunId,
      conditionRevisionId: condition.revision.id,
      conditionPayloadHash: condition.revision.payloadHash,
      causeType: 'cost_change',
      condition: condition.revision.condition,
      majorCondition: null,
      policy: {
        revisionId: condition.revision.id,
        payloadHash: '0'.repeat(64),
        version: 'decision-work-signal/3',
        clearAfterMs: 86400000,
        reopenAfterMs: 86400000,
        maxNormalGapMs: 21600000,
      },
      cohort: {
        populationId: measurements.populationId,
        cohortId: measurements.cohortId,
        definitionRevisionIds: [measurements.definition.id],
        basis: 'cohort_complete',
      },
    }
    const monitor = {
      ...draft,
      policy: { ...draft.policy, payloadHash: decisionMonitorPolicyHash(draft) },
    }
    const selection = {
      ...scope,
      caseId: f.caseId,
      decisionRecordId: selected.id,
      evaluationRunId: f.evaluationRunId,
      evaluationFingerprint: f.evaluation.document.fingerprint,
      alternativeRevisionId: apiAlternative.id,
      profileKey: LEGACY_SYNTHETIC_COMPANY_PROFILE_KEY,
    }
    const profile = {
      key: selection.profileKey,
      version: '1',
      serviceId: f.serviceId,
      monitors: [monitor],
      coverage: {
        populationId: measurements.populationId,
        cohortId: measurements.cohortId,
        definitionRevisionIds: [measurements.definition.id],
        targetCount: '100',
        unit: 'configuration',
      },
      commercial: {
        definitionRevisionId: measurements.definition.id,
        period: f.period,
        unit: 'effective_completion' as const,
      },
    }
    const companyDeps = {
      ...deps,
      unitOfWork,
      // sync는 사용료 원장과 후속 평가도 정상 명령으로 저장합니다.
      capabilities: enterpriseCapabilities({
        ...deps.capabilities,
        services: true,
        tca: true,
        decision_evaluations: true,
      }),
    }
    const profiles = createSyntheticCompanyTemplateProfile(companyDeps)
    const prepareProfile = profiles.prepare!
    profiles.prepare = async (...args) => {
      try {
        return await prepareProfile(...args)
      } catch (error) {
        console.error(
          '회사 template 시험 진단',
          (error as Error).name,
          (error as { field?: string }).field,
          (error as Error).message,
        )
        throw error
      }
    }
    const d = {
      ...companyDeps,
      profiles,
      evidence: {
        uow: { run: unitOfWork.writeSnapshot.bind(unitOfWork) },
        clock: { now: () => c.now.toISOString() },
        ids: { next: randomUUID },
        hasher: f.deps.hasher,
      },
      decisions: f.decisions,
    }
    const path = `/api/organizations/${scope.organizationId}/enterprise/synthetic-company-settings`,
      params = { organizationId: scope.organizationId }
    const { organizationId: _org, ...body } = selection
    void _org
    const query = new URLSearchParams(body).toString(),
      routes = createSyntheticCompanySettingsRoutes(d)
    const counts = async () =>
      (
        await f.f.database.client.query<{ sources: number; captures: number; audits: number }>(
          'select (select count(*) from enterprise_evidence_sources)::int as sources,(select count(*) from enterprise_evidence_capture_revisions)::int as captures,(select count(*) from audit_events)::int as audits',
        )
      ).rows[0]
    const before = await counts()
    expect(
      (await callRoute(routes.read, f.f.request(`${path}?${query}`, 'GET'), params)).status,
    ).toBe(404)
    expect(await counts()).toEqual(before)
    const key = randomUUID(),
      saved = await callRoute(
        routes.prepare,
        f.f.request(`${path}/prepare`, 'POST', body, key),
        params,
      )
    expect(saved.status, JSON.stringify(saved.body)).toBe(201)
    const synced = await callRoute(
      routes.sync,
      f.f.request(`${path}/sync`, 'POST', body, randomUUID()),
      params,
    )
    expect(synced.status, JSON.stringify(synced.body)).toBe(200)
    expect(synced.body).toMatchObject({ syntheticDependency: true, settings: saved.body })
    const after = await counts()
    expect(after).not.toEqual(before)
    expect(
      (await callRoute(routes.prepare, f.f.request(`${path}/prepare`, 'POST', body, key), params))
        .body,
    ).toEqual(saved.body)
    expect(
      (
        await callRoute(
          routes.prepare,
          f.f.request(`${path}/prepare`, 'POST', body, randomUUID()),
          params,
        )
      ).body,
    ).toEqual(saved.body)
    // 새 factory도 저장된 E02 자료에서 설정을 복원합니다.
    const restarted = createSyntheticCompanySettingsRoutes(d)
    expect(
      (await callRoute(restarted.read, f.f.request(`${path}?${query}`, 'GET'), params)).body,
    ).toEqual(saved.body)
    expect(await counts()).toEqual(after)
    const changed = createSyntheticCompanySettingsRoutes({
      ...d,
      profiles: createFixedSyntheticCompanyProfiles([
        {
          selection,
          profile: { ...profile, coverage: { ...profile.coverage, targetCount: '101' } },
        },
      ]),
    })
    expect(
      (
        await callRoute(
          changed.prepare,
          f.f.request(`${path}/prepare`, 'POST', body, randomUUID()),
          params,
        )
      ).status,
    ).toBe(409)
    expect(
      (
        await callRoute(
          routes.prepare,
          f.f.request(`${path}/prepare`, 'POST', { ...body, arbitraryData: {} }, randomUUID()),
          params,
        )
      ).status,
    ).toBe(400)
    expect(
      (
        await callRoute(
          routes.read,
          f.f.request(`${path}?${query}&profileKey=other`, 'GET'),
          params,
        )
      ).status,
    ).toBe(400)
    expect(
      (
        await callRoute(
          routes.prepare,
          f.f.request(
            `${path}/prepare`,
            'POST',
            { ...body, evaluationFingerprint: '0'.repeat(64) },
            randomUUID(),
          ),
          params,
        )
      ).status,
    ).not.toBe(201)
    expect(
      (
        await callRoute(
          routes.prepare,
          f.f.request(
            `${path}/prepare`,
            'POST',
            { ...body, alternativeRevisionId: randomUUID() },
            randomUUID(),
          ),
          params,
        )
      ).status,
    ).not.toBe(201)
    const rollbackSelection = { ...selection, profileKey: 'company/audit-rollback/1' },
      rollbackProfile = { ...profile, key: rollbackSelection.profileKey }
    const rollbackRoutes = createSyntheticCompanySettingsRoutes({
        ...d,
        profiles: createFixedSyntheticCompanyProfiles([
          { selection: rollbackSelection, profile: rollbackProfile },
        ]),
      }),
      rollbackBody = { ...body, profileKey: rollbackSelection.profileKey },
      rollbackKey = randomUUID(),
      beforeRollback = await counts()
    await f.f.database.client.query(
      "create function reject_company_prepare_audit() returns trigger language plpgsql as $$begin if NEW.action='enterprise.evidence.recorded' then raise exception 'company audit rejected';end if;return NEW;end$$",
    )
    await f.f.database.client.query(
      'create trigger reject_company_prepare_audit before insert on audit_events for each row execute function reject_company_prepare_audit()',
    )
    expect(
      (
        await callRoute(
          rollbackRoutes.prepare,
          f.f.request(`${path}/prepare`, 'POST', rollbackBody, rollbackKey),
          params,
        )
      ).status,
    ).toBe(500)
    expect(await counts()).toEqual(beforeRollback)
    expect(
      (
        await callRoute(
          rollbackRoutes.read,
          f.f.request(`${path}?${new URLSearchParams(rollbackBody)}`, 'GET'),
          params,
        )
      ).status,
    ).toBe(404)
    await f.f.database.client.query('drop trigger reject_company_prepare_audit on audit_events')
    expect(
      (
        await callRoute(
          rollbackRoutes.prepare,
          f.f.request(`${path}/prepare`, 'POST', rollbackBody, rollbackKey),
          params,
        )
      ).status,
    ).toBe(201)
    const raceSelection = { ...selection, profileKey: 'company/concurrent/1' }
    const raceProfile = { ...profile, key: raceSelection.profileKey }
    const race = createSyntheticCompanySettingsRoutes({
      ...d,
      profiles: createFixedSyntheticCompanyProfiles([
        { selection: raceSelection, profile: raceProfile },
      ]),
    })
    const raceBody = { ...body, profileKey: raceSelection.profileKey },
      beforeRace = await counts()
    const concurrent = await Promise.all(
      [0, 1].map(() =>
        callRoute(
          race.prepare,
          f.f.request(`${path}/prepare`, 'POST', raceBody, randomUUID()),
          params,
        ),
      ),
    )
    expect(concurrent.map((r) => r.status)).toEqual([201, 201])
    expect(concurrent[0]!.body).toEqual(concurrent[1]!.body)
    const afterRace = await counts()
    expect(Number(afterRace?.sources) - Number(beforeRace?.sources)).toBe(1)
    expect(Number(afterRace?.captures) - Number(beforeRace?.captures)).toBe(1)
    const firstSettings = saved.body as SyntheticCompanySettingsView
    const resolve = createSyntheticCompanyCommercialResolver({
      bindings: new ManageSyntheticCommercialBinding(d.evidence),
    })
    const commercialPin = {
      planRevisionId: randomUUID(),
      definitionRevisionId: firstSettings.settings.commercialFeed.definitionRevisionId,
      period: f.period,
      unit: firstSettings.settings.commercialFeed.unit,
    }
    const binding = await unitOfWork.readSnapshot((tx) =>
      resolve(c, scope, f.serviceId, tx, commercialPin),
    )
    expect(binding).toMatchObject({
      sourceRevisionId: firstSettings.settings.commercialFeed.sourceRevisionId,
      mappingRevisionId: firstSettings.settings.commercialFeed.mappingRevisionId,
    })
    expect(
      await unitOfWork.readSnapshot((tx) =>
        resolve(c, scope, f.serviceId, tx, { ...commercialPin, unit: 'conversation' }),
      ),
    ).toBeNull()
    const reselected = await f.decisions.record(c, {
      scope,
      caseId: f.caseId,
      expectedCaseRevisionId: f.caseRevision.id,
      logicalCommandId: randomUUID(),
      evaluationRunId: f.evaluationRunId,
      expectedCurrentDecisionRecordId: selected.id,
      selectionType: 'select',
      selectedAlternativeRevisionId: apiAlternative.id,
      reason: '같은 합성 기업 범위의 API 대안을 다시 명시 선택합니다.',
      conditions: [],
    })
    const reselectedBody = { ...body, decisionRecordId: reselected.id }
    const reselectedResult = await callRoute(
      routes.prepare,
      f.f.request(`${path}/prepare`, 'POST', reselectedBody, randomUUID()),
      params,
    )
    expect(reselectedResult.status, JSON.stringify(reselectedResult.body)).toBe(201)
    const secondSettings = reselectedResult.body as SyntheticCompanySettingsView
    expect(secondSettings.evidenceRevisionId).not.toBe(firstSettings.evidenceRevisionId)
    expect(secondSettings.settings.commercialFeed).toEqual(firstSettings.settings.commercialFeed)
    expect(
      await unitOfWork.readSnapshot((tx) => resolve(c, scope, f.serviceId, tx, commercialPin)),
    ).toEqual(binding)
    expect(
      (await callRoute(routes.prepare, f.f.request(`${path}/prepare`, 'POST', body, key), params))
        .status,
    ).toBe(409)
    const stored = saved.body as { sourceRevisionId: string }
    const context = { scope: 'organization' as const, ...scope },
      control = await unitOfWork.readSnapshot((tx) =>
        tx.evidence.getSourceControl(context, stored.sourceRevisionId),
      )
    if (!control?.currentRightsRevisionId) throw new Error('rights required')
    const rights = await unitOfWork.readSnapshot((tx) =>
      tx.evidence.getRightsRevision(context, control.currentRightsRevisionId!),
    )
    if (!rights) throw new Error('rights required')
    await new ReviewEnterpriseSourceRights(d.evidence).execute(
      c.actor,
      context,
      stored.sourceRevisionId,
      {
        evidenceLocation: 'document:test-company-policy',
        permissions: { ...rights.permissions, read: 'denied', process: 'denied' },
        validFrom: null,
        validUntil: null,
        attribution: null,
        restrictions: [],
      },
      { revisionId: rights.id, generation: control.rightsGeneration },
    )
    expect(
      (await callRoute(routes.read, f.f.request(`${path}?${query}`, 'GET'), params)).status,
    ).not.toBe(200)
    expect(
      (await callRoute(routes.prepare, f.f.request(`${path}/prepare`, 'POST', body, key), params))
        .status,
    ).not.toBe(201)
  }, 120000)
})
