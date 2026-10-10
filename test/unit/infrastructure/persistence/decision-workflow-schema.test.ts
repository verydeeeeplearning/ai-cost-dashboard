import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  decisionWorkflowIdentitySchema,
  decisionWorkflowRevisionSchema,
  decisionWorkflowRevisionHash,
} from '@/infrastructure/persistence/decision-workflow-schema'
import { workflowFixture } from '../../../support/decision-workflow'

describe('의사결정 작업의 고정 저장 형식', () => {
  it('현재 work item 형식과 hash를 JSON 왕복에서 보존한다', () => {
    const f = workflowFixture()
    expect(decisionWorkflowRevisionSchema.parse(JSON.parse(JSON.stringify(f.revision)))).toEqual(
      f.revision,
    )
    expect(decisionWorkflowRevisionHash(f.revision)).toBe(f.revision.payloadHash)
  })
  it('상태·payload 필드를 자유 JSON으로 받아들이지 않는다', () => {
    const value = workflowFixture().revision
    expect(
      decisionWorkflowRevisionSchema.safeParse({
        ...value,
        fields: { ...value.fields, unknown: true },
      }).success,
    ).toBe(false)
    expect(
      decisionWorkflowRevisionSchema.safeParse({
        ...value,
        fields: { ...value.fields, state: 'approved' },
      }).success,
    ).toBe(false)
    expect(
      decisionWorkflowRevisionSchema.safeParse({ ...value, syntheticDependency: false }).success,
    ).toBe(false)
    expect(decisionWorkflowRevisionSchema.safeParse({ ...value, schemaVersion: 2 }).success).toBe(
      false,
    )
  })
  it('head·부모·개정 번호의 일치를 검사한다', () => {
    const f = workflowFixture()
    expect(decisionWorkflowIdentitySchema.safeParse({ ...f.identity, generation: 1 }).success).toBe(
      false,
    )
    expect(decisionWorkflowRevisionSchema.safeParse({ ...f.revision, revisionNo: 2 }).success).toBe(
      false,
    )
    expect(
      decisionWorkflowRevisionSchema.safeParse({ ...f.revision, entityId: f.revision.id }).success,
    ).toBe(false)
  })
  it('고정 평가가 없는 검토 요청과 결정 없는 실행 계획은 거부한다', () => {
    const value = workflowFixture().revision
    expect(
      decisionWorkflowRevisionSchema.safeParse({
        ...value,
        kind: 'review_request',
        fields: {
          state: 'submitted',
          ownerRole: 'reviewer',
          assigneeUserId: null,
          reason: '검토',
          supersedesRequestId: null,
        },
      }).success,
    ).toBe(false)
    expect(
      decisionWorkflowRevisionSchema.safeParse({
        ...value,
        kind: 'execution_plan',
        fields: {
          state: 'planned',
          ownerRole: 'operator',
          assigneeUserId: null,
          plannedStart: value.createdAt,
          plannedEnd: '2026-10-11T00:00:00Z',
          targetDescription: '합성 상담 업무',
          successCriteria: ['품질 유지'],
          rollbackCriteria: [],
          observationRevisionIds: [],
        },
      }).success,
    ).toBe(false)
  })
  it('분석 작업은 실행 상태와 lease·완료 참조가 일치해야 한다', () => {
    const value = workflowFixture().revision
    const job = {
      ...value,
      kind: 'analysis_job',
      caseRevisionId: randomUUID(),
      fields: {
        state: 'queued',
        analysisKind: 'decision',
        inputManifestHash: 'a'.repeat(64),
        engineVersion: 'v1',
        policyVersion: 'v1',
        parameters: { axis: 'none', values: [] },
        attempt: 0,
        leaseGeneration: 0,
        leaseOwner: null,
        leaseUntil: null,
        errorCode: null,
      },
    }
    expect(decisionWorkflowRevisionSchema.safeParse(job).success).toBe(true)
    for (const axis of ['gpu_utilization', 'fx_rate']) {
      expect(() =>
        decisionWorkflowRevisionSchema.safeParse({
          ...job,
          fields: {
            ...job.fields,
            analysisKind: 'sensitivity',
            parameters: { axis, values: ['NaN'] },
          },
        }),
      ).not.toThrow()
      expect(
        decisionWorkflowRevisionSchema.safeParse({
          ...job,
          fields: {
            ...job.fields,
            analysisKind: 'sensitivity',
            parameters: { axis, values: ['NaN'] },
          },
        }).success,
      ).toBe(false)
    }
    const normalized = decisionWorkflowRevisionSchema.parse({
      ...job,
      fields: {
        ...job.fields,
        analysisKind: 'sensitivity',
        parameters: { axis: 'monthly_demand', values: ['-0', '001.00'] },
      },
    })
    if (normalized.kind !== 'analysis_job' || normalized.schemaVersion !== 1)
      throw new Error('분석 작업이 필요합니다.')
    expect(normalized.fields.parameters.values).toEqual(['0', '1'])
    const { parameters: omitted, ...withoutParameters } = job.fields
    void omitted
    expect(
      decisionWorkflowRevisionSchema.safeParse({ ...job, fields: withoutParameters }).success,
    ).toBe(false)
    expect(
      decisionWorkflowRevisionSchema.safeParse({
        ...job,
        fields: {
          ...job.fields,
          analysisKind: 'sensitivity',
          parameters: { axis: 'monthly_demand', values: ['150000', '150001'] },
        },
      }).success,
    ).toBe(true)
    expect(
      decisionWorkflowRevisionSchema.safeParse({
        ...job,
        fields: {
          ...job.fields,
          analysisKind: 'sensitivity',
          parameters: { axis: 'none', values: [] },
        },
      }).success,
    ).toBe(false)
    expect(
      decisionWorkflowRevisionSchema.safeParse({
        ...job,
        fields: { ...job.fields, state: 'running' },
      }).success,
    ).toBe(false)
    expect(
      decisionWorkflowRevisionSchema.safeParse({
        ...job,
        fields: { ...job.fields, state: 'completed' },
      }).success,
    ).toBe(false)
    expect(
      decisionWorkflowRevisionSchema.safeParse({
        ...job,
        fields: { ...job.fields, leaseOwner: randomUUID() },
      }).success,
    ).toBe(false)
  })
  it('UUID와 시각 표기가 달라도 정규화한 같은 입력의 hash를 사용한다', () => {
    const value = workflowFixture().revision
    const other = { ...value, id: value.id.toUpperCase(), createdAt: '2026-10-10T09:00:00+09:00' }
    expect(decisionWorkflowRevisionHash(other)).toBe(value.payloadHash)
    expect(decisionWorkflowRevisionSchema.parse(other).createdAt).toBe(value.createdAt)
  })
})
