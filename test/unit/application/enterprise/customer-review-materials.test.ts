import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type {
  ReviseCustomerReviewMaterialsInput,
  EvaluateCustomerReviewMaterialsInput,
} from '@/application/enterprise/use-cases/revise-customer-review-materials'
import type {
  CustomerReviewEvaluationRun,
  ResolvedCustomerReviewMaterial,
} from '@/domain/enterprise/customer-review-materials'
import { customerReviewMaterialsFixture } from '../../../support/customer-review-materials'
const asInput = (value: unknown) => value as ReviseCustomerReviewMaterialsInput
const asEvaluation = (value: unknown) => value as EvaluateCustomerReviewMaterialsInput

describe('J08 고정 고객 자료의 부분 교체', () => {
  it('일부 제공 뒤 남은 필드와 합성 의존을 유지하고 초기 문서 bytes를 보존한다', async () => {
    const f = await customerReviewMaterialsFixture(),
      before = canonicalJson(f.base.state.creations)
    const material = f.material(['qualityPopulation'], 'measurement_dataset', false)
    const input = f.revisionInput([material]),
      draft = canonicalJson(input)
    const result = await f.revise.execute(f.context, input)
    expect(result.requirements[0]?.providedFields).toEqual(['qualityPopulation'])
    expect(result.missingFields).toEqual(['quality.acceptedOutcomes', 'quality.reviewMinutes'])
    expect(result.remainingSyntheticDependencies).toEqual(result.missingFields)
    expect(result.syntheticDependency).toBe(true)
    expect(result.completeness).toBe('partial')
    expect(result.approvalState).toBe('not_approved')
    expect(result.reviewId).toBe(f.initial.id)
    expect(result.reviewRevisionId).toBe(f.initial.revisionId)
    expect(result.derivedFrom).toEqual(f.initial.derivedFrom)
    expect(f.state.head).toEqual({ revisionId: result.id, generation: 1 })
    expect(canonicalJson(f.base.state.creations)).toBe(before)
    expect(canonicalJson(input)).toBe(draft)
    expect(f.state.audit[0]?.action).toBe('enterprise.customer_review_materials_revised')
    expect(result).not.toHaveProperty('internalValues')
    expect(result).not.toHaveProperty('observations')
  })
  it('고정 공개 참조를 보존하고 현재 공개 참조 gate를 다시 검사한다', async () => {
    const f = await customerReviewMaterialsFixture('OPS-MONTH', true)
    const r = await f.revise.execute(
      f.context,
      f.revisionInput([f.material(['qualityPopulation'])]),
    )
    expect(r.publicReferences).toEqual(f.initial.publicReferences)
    f.state.publicAllowed = false
    await expect(f.revise.read(f.context, f.scope, f.initial.id, r.id)).rejects.toMatchObject({
      code: 'EVIDENCE_ACCESS_REVOKED',
    })
  })
  it.each(['PF-Q4', 'B-CASH', 'OPS-MONTH', 'P-PRODUCT'] as const)(
    '%s의 미입수는 0·제공 완료·실적으로 바뀌지 않는다',
    async (id) => {
      const f = await customerReviewMaterialsFixture(id)
      const r = await f.revise.execute(f.context, f.revisionInput())
      expect(r.completeness).toBe('unknown')
      expect(r.submittedRequirementKeys).toEqual([])
      expect(r.unsubmittedRequirementKeys).toEqual([f.initial.requirements[0]!.key])
      expect(r.missingFields).toHaveLength(3)
      expect(r.syntheticDependency).toBe(true)
      expect(r.requirements[0]?.status).toBe('missing')
    },
  )
  it('다음 자료 교체는 새 ID·generation과 이전 고정 bytes를 보존한다', async () => {
    const f = await customerReviewMaterialsFixture()
    const first = await f.revise.execute(
      f.context,
      f.revisionInput([f.material(['qualityPopulation'])]),
    )
    const fixed = canonicalJson(f.state.revisions[0])
    const second = await f.revise.execute(
      f.context,
      f.revisionInput([f.material(['acceptedOutcomes'])]),
    )
    expect(second.id).not.toBe(first.id)
    expect(second.parentRevisionId).toBe(first.id)
    expect(second.generation).toBe(2)
    expect(canonicalJson(f.state.revisions[0])).toBe(fixed)
    expect(second.missingFields).toEqual(['quality.qualityPopulation', 'quality.reviewMinutes'])
  })
  it('여러 고정 자료의 필드만 조합하고 합성 자료를 고객 관측으로 승격하지 않는다', async () => {
    const f = await customerReviewMaterialsFixture()
    const refs = [
      f.material(['qualityPopulation'], 'measurement_dataset', false),
      f.material(['acceptedOutcomes'], 'measurement_dataset', false),
      f.material(['reviewMinutes'], 'measurement_dataset', true),
    ]
    const r = await f.revise.execute(f.context, f.revisionInput(refs))
    expect(r.completeness).toBe('complete')
    expect(r.missingFields).toEqual([])
    expect(r.remainingSyntheticDependencies).toEqual(['quality.reviewMinutes'])
    expect(r.syntheticDependency).toBe(true)
    expect(r.approvalState).toBe('not_approved')
  })
  it('지원하지 않는 의미의 자료는 제출 상태와 missing을 함께 유지한다', async () => {
    const f = await customerReviewMaterialsFixture()
    const r = await f.revise.execute(f.context, f.revisionInput([f.material([])]))
    expect(r.submittedRequirementKeys).toEqual(['quality'])
    expect(r.unsubmittedRequirementKeys).toEqual([])
    expect(r.requirements[0]?.status).toBe('missing')
    expect(r.missingFields).toHaveLength(3)
  })
  it('명시적 빈 참조로 기존 연결을 제거하고 missing을 복원한다', async () => {
    const f = await customerReviewMaterialsFixture()
    await f.revise.execute(f.context, f.revisionInput([f.material(['qualityPopulation'])]))
    const next = await f.revise.execute(f.context, f.revisionInput())
    expect(next.requirements[0]?.materials).toEqual([])
    expect(next.missingFields).toHaveLength(3)
    expect(f.state.revisions).toHaveLength(2)
  })
  it('같은 명령 재전송은 동일 ID이며 생성·감사는 1회다', async () => {
    const f = await customerReviewMaterialsFixture(),
      input = f.revisionInput([f.material(['qualityPopulation'])])
    const a = await f.revise.execute(f.context, input),
      ids = f.state.ids
    const b = await f.revise.execute(f.context, input)
    expect(b).toEqual(a)
    expect(f.state.ids).toBe(ids)
    expect(f.state.revisions).toHaveLength(1)
    expect(f.state.audit).toHaveLength(1)
  })
  it('동시 반복 클릭도 같은 명령에 하나의 고정 revision만 만든다', async () => {
    const f = await customerReviewMaterialsFixture(),
      input = f.revisionInput([f.material(['qualityPopulation'])])
    const results = await Promise.all([
      f.revise.execute(f.context, input),
      f.revise.execute(f.context, input),
    ])
    expect(results[0]).toEqual(results[1])
    expect(f.state.revisions).toHaveLength(1)
  })
  it('명령 키의 다른 body는 충돌하고 저장값을 보존한다', async () => {
    const f = await customerReviewMaterialsFixture(),
      input = f.revisionInput()
    await f.revise.execute(f.context, input)
    await expect(
      f.revise.execute(f.context, {
        ...input,
        changes: [
          { requirementKey: 'quality', references: [f.material(['qualityPopulation']).reference] },
        ],
      }),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' })
    expect(f.state.revisions).toHaveLength(1)
  })
  it('stale head에서 서버 상태와 호출자의 초안을 보존한다', async () => {
    const f = await customerReviewMaterialsFixture(),
      stale = f.revisionInput([f.material(['qualityPopulation'])]),
      draft = canonicalJson(stale)
    await f.revise.execute(f.context, f.revisionInput())
    await expect(f.revise.execute(f.context, stale)).rejects.toMatchObject({
      code: 'STALE_REVISION',
    })
    expect(canonicalJson(stale)).toBe(draft)
    expect(f.state.revisions).toHaveLength(1)
  })
  it.each(['auditFails', 'insertFails', 'commandFails', 'casFails'] as const)(
    '%s에서 revision·head·명령·감사 전체를 rollback한다',
    async (failure) => {
      const f = await customerReviewMaterialsFixture()
      f.state[failure] = true
      await expect(
        f.revise.execute(f.context, f.revisionInput([f.material(['qualityPopulation'])])),
      ).rejects.toThrow()
      expect(f.state.revisions).toEqual([])
      expect(f.state.head).toEqual({ revisionId: null, generation: 0 })
      expect(f.state.commands).toEqual([])
      expect(f.state.audit).toEqual([])
    },
  )
  it.each([
    'writes',
    'processRights',
    'internalReportRights',
    'sourceActive',
    'readRights',
  ] as const)('%s 회수는 신규 저장과 같은 키 replay를 차단한다', async (permission) => {
    const f = await customerReviewMaterialsFixture(),
      input = f.revisionInput([f.material(['qualityPopulation'])])
    await f.revise.execute(f.context, input)
    f.state[permission] = false
    await expect(f.revise.execute(f.context, input)).rejects.toThrow()
    await expect(
      f.revise.execute(f.context, f.revisionInput([f.material(['acceptedOutcomes'])])),
    ).rejects.toThrow()
    expect(f.state.revisions).toHaveLength(1)
  })
  it('write/process/internal_report를 회수해도 현재 read의 과거 고정 조회는 가능하다', async () => {
    const f = await customerReviewMaterialsFixture(),
      r = await f.revise.execute(f.context, f.revisionInput([f.material(['qualityPopulation'])]))
    f.state.writes = false
    f.state.processRights = false
    f.state.internalReportRights = false
    const before = f.state.processCalls
    expect(await f.revise.read(f.context, f.scope, f.initial.id, r.id)).toEqual(r)
    expect(f.state.processCalls).toBe(before)
  })
  it.each(['revokeAfterCommit', 'revokeAfterSnapshot'] as const)(
    '%s 후 fresh read가 응답을 차단한다',
    async (flag) => {
      const f = await customerReviewMaterialsFixture()
      if (flag === 'revokeAfterCommit') {
        f.state[flag] = true
        await expect(
          f.revise.execute(f.context, f.revisionInput([f.material(['qualityPopulation'])])),
        ).rejects.toMatchObject({ code: 'FORBIDDEN' })
        expect(f.state.revisions).toHaveLength(1)
      } else {
        const r = await f.revise.execute(
          f.context,
          f.revisionInput([f.material(['qualityPopulation'])]),
        )
        f.state[flag] = true
        await expect(f.revise.read(f.context, f.scope, f.initial.id, r.id)).rejects.toMatchObject({
          code: 'FORBIDDEN',
        })
      }
    },
  )
  it.each([
    ['조직', (m: ResolvedCustomerReviewMaterial) => ({ ...m, organizationId: randomUUID() })],
    ['mode', (m: ResolvedCustomerReviewMaterial) => ({ ...m, dataMode: 'demo' })],
    ['업무', (m: ResolvedCustomerReviewMaterial) => ({ ...m, serviceId: randomUUID() })],
    [
      '기간',
      (m: ResolvedCustomerReviewMaterial) => ({
        ...m,
        period: { ...m.period, end: '2026-12-01T00:00:00Z' },
      }),
    ],
    [
      'hash',
      (m: ResolvedCustomerReviewMaterial) => ({
        ...m,
        reference: { ...m.reference, payloadHash: 'a'.repeat(64) },
      }),
    ],
    ['schema', (m: ResolvedCustomerReviewMaterial) => ({ ...m, schemaVersion: 2 })],
    [
      '필드 의미',
      (m: ResolvedCustomerReviewMaterial) => ({
        ...m,
        providedFields: [{ ...m.providedFields[0]!, semantic: 'accepted_outcome_count' }],
      }),
    ],
    [
      '원천 path',
      (m: ResolvedCustomerReviewMaterial) => ({
        ...m,
        providedFields: [{ ...m.providedFields[0]!, path: 'madeUp' }],
      }),
    ],
    [
      '계보',
      (m: ResolvedCustomerReviewMaterial) => ({
        ...m,
        lineage: [{ ...m.lineage[0]!, dataMode: 'demo' }],
      }),
    ],
  ] as const)('resolver의 잘못된 %s를 거부한다', async (_name, mutate) => {
    const f = await customerReviewMaterialsFixture(),
      m = f.material(['qualityPopulation'])
    f.state.resolverTransform = (value) => mutate(value) as ResolvedCustomerReviewMaterial
    await expect(f.revise.execute(f.context, f.revisionInput([m]))).rejects.toThrow()
    expect(f.state.revisions).toEqual([])
  })
  it('요구에 없는 필드를 다른 typed 자료로 공급할 수 없다', async () => {
    const f = await customerReviewMaterialsFixture()
    await expect(
      f.revise.execute(
        f.context,
        f.revisionInput([f.material(['paymentEvents'], 'commercial_contract')]),
      ),
    ).rejects.toThrow()
  })
  it.each([
    { rawValues: { acceptedOutcomes: '100' } },
    { syntheticDependency: false },
    { status: 'provided' },
    { approvalState: 'approved' },
    { resultHash: 'a'.repeat(64) },
    { rights: 'allowed' },
  ])('클라이언트 확장 선언 %j를 거부한다', async (extra) => {
    const f = await customerReviewMaterialsFixture()
    await expect(
      f.revise.execute(f.context, asInput({ ...f.revisionInput(), ...extra })),
    ).rejects.toThrow()
  })
  it('demo 내부 ID·mode와 감사 derivedFrom 원문 조회를 거부한다', async () => {
    const f = await customerReviewMaterialsFixture()
    await expect(
      f.revise.execute(
        f.context,
        asInput({ ...f.revisionInput(), scope: { ...f.scope, dataMode: 'demo' } }),
      ),
    ).rejects.toThrow()
    await expect(
      f.revise.execute(
        f.context,
        asInput({
          ...f.revisionInput(),
          changes: [
            {
              requirementKey: 'quality',
              references: [
                {
                  kind: 'measurement_dataset',
                  revisionId: f.initial.derivedFrom.fixtureRevisionId,
                  payloadHash: 'a'.repeat(64),
                },
              ],
            },
          ],
        }),
      ),
    ).rejects.toThrow()
    await expect(
      f.revise.read(f.context, f.scope, f.initial.id, f.initial.derivedFrom.fixtureRevisionId),
    ).rejects.toThrow()
  })
  it('다른 조직·업무·알 수 없는 요구 키·중복 참조를 거부한다', async () => {
    const f = await customerReviewMaterialsFixture(),
      m = f.material(['qualityPopulation'])
    for (const input of [
      { ...f.revisionInput(), scope: { ...f.scope, organizationId: randomUUID() } },
      { ...f.revisionInput(), serviceId: randomUUID() },
      {
        ...f.revisionInput([m]),
        changes: [{ requirementKey: 'invented', references: [m.reference] }],
      },
      {
        ...f.revisionInput([m]),
        changes: [{ requirementKey: 'quality', references: [m.reference, m.reference] }],
      },
    ])
      await expect(f.revise.execute(f.context, input)).rejects.toThrow()
    expect(f.state.revisions).toEqual([])
  })
  it('저장 문서 hash와 scope를 변조하면 과거 조회를 거부한다', async () => {
    const f = await customerReviewMaterialsFixture(),
      r = await f.revise.execute(f.context, f.revisionInput())
    f.state.revisions[0] = { ...r, payloadHash: 'a'.repeat(64) }
    await expect(f.revise.read(f.context, f.scope, f.initial.id, r.id)).rejects.toMatchObject({
      code: 'INTEGRITY_VIOLATION',
    })
  })
  it('초기 문서의 요구 필드 변조는 재hash해도 거부한다', async () => {
    const f = await customerReviewMaterialsFixture(),
      initial = f.base.state.creations[0]!.review
    f.base.state.creations[0] = {
      ...f.base.state.creations[0]!,
      review: await f.rehash({
        ...initial,
        requirements: initial.requirements.map((need) => ({
          ...need,
          requiredFields: ['invented'],
        })),
      }),
    }
    await expect(f.revise.execute(f.context, f.revisionInput())).rejects.toThrow()
  })
  it('응답 객체를 변경해도 저장된 불변 문서는 바뀌지 않는다', async () => {
    const f = await customerReviewMaterialsFixture(),
      r = await f.revise.execute(f.context, f.revisionInput())
    const saved = canonicalJson(f.state.revisions)
    ;(r.requirements as unknown[]).pop()
    expect(canonicalJson(f.state.revisions)).toBe(saved)
  })
})

describe('J08 새 typed 평가와 과거 고정 결과', () => {
  it.each(['tca', 'economic'] as const)(
    '%s 엔진의 새 저장 run과 자료 manifest를 연결한다',
    async (kind) => {
      const f = await customerReviewMaterialsFixture(),
        initial = canonicalJson(f.base.state.creations)
      const material = await f.revise.execute(
        f.context,
        f.revisionInput([f.material(['qualityPopulation'])]),
      )
      const link = await f.evaluate.execute(f.context, f.evaluationInput(kind))
      expect(link.run.materialManifestHash).toBe(material.payloadHash)
      expect(link.run.materialRevisionId).toBe(material.id)
      expect(link.run.nextInput).toEqual(material.missingFields)
      expect(link.run.resultState).toBe('partial')
      expect(link.resultLabel).toBe('synthetic_dependent')
      expect(link.approvalState).toBe('not_approved')
      expect(link.id).not.toBe(link.run.runId)
      expect(f.state.freezeCalls).toBe(1)
      expect(canonicalJson(f.base.state.creations)).toBe(initial)
      expect(f.state.audit.at(-1)?.action).toBe('enterprise.customer_review_evaluated')
    },
  )
  it('새 자료와 평가를 만들어도 과거 자료·평가·엔진 run bytes를 변경하지 않는다', async () => {
    const f = await customerReviewMaterialsFixture()
    await f.revise.execute(f.context, f.revisionInput([f.material(['qualityPopulation'])]))
    const old = await f.evaluate.execute(f.context, f.evaluationInput())
    const fixed = {
      material: canonicalJson(f.state.revisions[0]),
      link: canonicalJson(f.state.links[0]),
      run: canonicalJson(f.state.runs[0]),
    }
    await f.revise.execute(f.context, f.revisionInput([f.material(['acceptedOutcomes'])]))
    const next = await f.evaluate.execute(f.context, f.evaluationInput('economic'))
    expect(next.id).not.toBe(old.id)
    expect(next.run.runId).not.toBe(old.run.runId)
    expect(canonicalJson(f.state.revisions[0])).toBe(fixed.material)
    expect(canonicalJson(f.state.links[0])).toBe(fixed.link)
    expect(canonicalJson(f.state.runs[0])).toBe(fixed.run)
    expect(await f.evaluate.read(f.context, f.scope, f.initial.id, old.id)).toEqual(old)
  })
  it('같은 평가 명령의 반복 클릭은 엔진 계산·감사를 반복하지 않는다', async () => {
    const f = await customerReviewMaterialsFixture()
    await f.revise.execute(f.context, f.revisionInput([f.material(['qualityPopulation'])]))
    const input = f.evaluationInput(),
      a = await f.evaluate.execute(f.context, input),
      b = await f.evaluate.execute(f.context, input)
    expect(a).toEqual(b)
    expect(f.state.freezeCalls).toBe(1)
    expect(f.state.links).toHaveLength(1)
  })
  it('같은 키의 엔진 변경과 revision 명령 혼용을 거부한다', async () => {
    const f = await customerReviewMaterialsFixture(),
      revisionInput = f.revisionInput()
    await f.revise.execute(f.context, revisionInput)
    const input = f.evaluationInput()
    await f.evaluate.execute(f.context, input)
    await expect(
      f.evaluate.execute(f.context, { ...input, evaluationKind: 'economic' }),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' })
    await expect(
      f.evaluate.execute(f.context, { ...input, logicalCommandId: revisionInput.logicalCommandId }),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' })
  })
  it('stale 평가 요청은 새 엔진 run을 만들지 않는다', async () => {
    const f = await customerReviewMaterialsFixture()
    await f.revise.execute(f.context, f.revisionInput())
    const stale = f.evaluationInput()
    await f.revise.execute(f.context, f.revisionInput())
    await expect(f.evaluate.execute(f.context, stale)).rejects.toMatchObject({
      code: 'STALE_REVISION',
    })
    expect(f.state.freezeCalls).toBe(0)
  })
  it.each([
    'auditFails',
    'insertFails',
    'commandFails',
    'engineFails',
    'engineDoesNotStore',
  ] as const)('%s면 새 run·link·감사·명령을 함께 rollback한다', async (failure) => {
    const f = await customerReviewMaterialsFixture()
    await f.revise.execute(f.context, f.revisionInput([f.material(['qualityPopulation'])]))
    const before = {
      audit: canonicalJson(f.state.audit),
      commands: canonicalJson(f.state.commands),
      head: canonicalJson(f.state.head),
    }
    f.state[failure] = true
    await expect(f.evaluate.execute(f.context, f.evaluationInput())).rejects.toThrow()
    expect(f.state.runs).toEqual([])
    expect(f.state.links).toEqual([])
    expect(canonicalJson(f.state.audit)).toBe(before.audit)
    expect(canonicalJson(f.state.commands)).toBe(before.commands)
    expect(canonicalJson(f.state.head)).toBe(before.head)
  })
  it.each([
    ['run ID', (r: CustomerReviewEvaluationRun) => ({ ...r, runId: randomUUID() })],
    [
      'manifest',
      (r: CustomerReviewEvaluationRun) => ({ ...r, materialManifestHash: 'a'.repeat(64) }),
    ],
    ['미입수', (r: CustomerReviewEvaluationRun) => ({ ...r, missingFields: [] })],
    ['후속 입력', (r: CustomerReviewEvaluationRun) => ({ ...r, nextInput: [] })],
    ['합성 라벨', (r: CustomerReviewEvaluationRun) => ({ ...r, syntheticDependency: false })],
    ['완료 승격', (r: CustomerReviewEvaluationRun) => ({ ...r, resultState: 'complete' })],
    ['엔진 version', (r: CustomerReviewEvaluationRun) => ({ ...r, engineVersion: 'fixture' })],
    ['결과 hash', (r: CustomerReviewEvaluationRun) => ({ ...r, resultHash: 'bad' })],
    ['조직', (r: CustomerReviewEvaluationRun) => ({ ...r, organizationId: randomUUID() })],
  ] as const)('엔진 receipt의 잘못된 %s를 거부한다', async (_name, mutate) => {
    const f = await customerReviewMaterialsFixture()
    await f.revise.execute(f.context, f.revisionInput([f.material(['qualityPopulation'])]))
    f.state.runTransform = (value) => mutate(value) as CustomerReviewEvaluationRun
    await expect(f.evaluate.execute(f.context, f.evaluationInput())).rejects.toThrow()
    expect(f.state.runs).toEqual([])
    expect(f.state.links).toEqual([])
  })
  it('write/process 회수 뒤 과거 read는 가능하고 재평가·replay는 차단한다', async () => {
    const f = await customerReviewMaterialsFixture()
    await f.revise.execute(f.context, f.revisionInput([f.material(['qualityPopulation'])]))
    const input = f.evaluationInput(),
      link = await f.evaluate.execute(f.context, input)
    f.state.writes = false
    f.state.processRights = false
    f.state.internalReportRights = false
    const processCalls = f.state.processCalls
    expect(await f.evaluate.read(f.context, f.scope, f.initial.id, link.id)).toEqual(link)
    expect(f.state.processCalls).toBe(processCalls)
    await expect(f.evaluate.execute(f.context, input)).rejects.toThrow()
    expect(f.state.freezeCalls).toBe(1)
  })
  it('current read 회수는 과거 고정 run을 변경하지 않고 조회를 차단한다', async () => {
    const f = await customerReviewMaterialsFixture()
    await f.revise.execute(f.context, f.revisionInput([f.material(['qualityPopulation'])]))
    const link = await f.evaluate.execute(f.context, f.evaluationInput()),
      bytes = canonicalJson(f.state.runs)
    f.state.readRights = false
    await expect(f.evaluate.read(f.context, f.scope, f.initial.id, link.id)).rejects.toMatchObject({
      code: 'EVIDENCE_ACCESS_REVOKED',
    })
    expect(canonicalJson(f.state.runs)).toBe(bytes)
  })
  it('클라이언트 resultHash·제공 완료 선언과 다른 mode 평가를 거부한다', async () => {
    const f = await customerReviewMaterialsFixture()
    await f.revise.execute(f.context, f.revisionInput())
    for (const extra of [
      { resultHash: 'a'.repeat(64) },
      { syntheticDependency: false },
      { status: 'complete' },
      { scope: { ...f.scope, dataMode: 'demo' } },
    ])
      await expect(
        f.evaluate.execute(f.context, asEvaluation({ ...f.evaluationInput(), ...extra })),
      ).rejects.toThrow()
    expect(f.state.freezeCalls).toBe(0)
  })
})

describe('J08 현재 권리와 고정 ID의 추가 경계', () => {
  it('저장 직후 process 회수도 성공 응답을 차단하고 고정 문서는 보존한다', async () => {
    const f = await customerReviewMaterialsFixture()
    f.state.postCommitProcessRevoke = true
    await expect(
      f.revise.execute(f.context, f.revisionInput([f.material(['qualityPopulation'])])),
    ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
    expect(f.state.revisions).toHaveLength(1)
    const r = f.state.revisions[0]!
    expect(await f.revise.read(f.context, f.scope, f.initial.id, r.id)).toEqual(r)
  })
  it('새 평가 저장 직후 process 회수는 응답을 차단하고 과거 read는 허용한다', async () => {
    const f = await customerReviewMaterialsFixture()
    await f.revise.execute(f.context, f.revisionInput([f.material(['qualityPopulation'])]))
    f.state.postCommitProcessRevoke = true
    await expect(f.evaluate.execute(f.context, f.evaluationInput())).rejects.toMatchObject({
      code: 'EVIDENCE_ACCESS_REVOKED',
    })
    expect(f.state.links).toHaveLength(1)
    expect(await f.evaluate.read(f.context, f.scope, f.initial.id, f.state.links[0]!.id)).toEqual(
      f.state.links[0],
    )
  })
  it('head가 진전된 뒤 같은 과거 명령은 원래 revision만 반환한다', async () => {
    const f = await customerReviewMaterialsFixture(),
      input = f.revisionInput([f.material(['qualityPopulation'])])
    const old = await f.revise.execute(f.context, input)
    await f.revise.execute(f.context, f.revisionInput([f.material(['acceptedOutcomes'])]))
    expect(await f.revise.execute(f.context, input)).toEqual(old)
    expect(f.state.head.generation).toBe(2)
    expect(f.state.revisions).toHaveLength(2)
  })
  it('이미 저장한 revision ID를 서버 ID 공급자가 재사용하면 거부한다', async () => {
    const f = await customerReviewMaterialsFixture(),
      r = await f.revise.execute(f.context, f.revisionInput())
    f.state.returnIds = [r.id]
    await expect(f.revise.execute(f.context, f.revisionInput())).rejects.toMatchObject({
      code: 'INTEGRITY_VIOLATION',
    })
    expect(f.state.revisions).toHaveLength(1)
  })
  it('초기 customer ID나 기존 엔진 run ID를 새 평가 ID로 재사용하지 않는다', async () => {
    const f = await customerReviewMaterialsFixture()
    await f.revise.execute(f.context, f.revisionInput())
    const first = await f.evaluate.execute(f.context, f.evaluationInput())
    f.state.returnIds = [f.initial.id]
    await expect(f.evaluate.execute(f.context, f.evaluationInput())).rejects.toMatchObject({
      code: 'INTEGRITY_VIOLATION',
    })
    f.state.returnIds = [randomUUID(), first.run.runId]
    await expect(f.evaluate.execute(f.context, f.evaluationInput())).rejects.toMatchObject({
      code: 'INTEGRITY_VIOLATION',
    })
    expect(f.state.freezeCalls).toBe(1)
  })
  it('현재 지원하지 않는 native schema version은 거부한다', async () => {
    const f = await customerReviewMaterialsFixture(),
      m = f.material(['qualityPopulation'])
    f.state.resolverTransform = (value) =>
      ({ ...value, nativeSchemaVersion: 2 }) as unknown as ResolvedCustomerReviewMaterial
    await expect(f.revise.execute(f.context, f.revisionInput([m]))).rejects.toThrow()
  })
  it('고정 run bytes가 변조되면 이전 link 조회를 거부한다', async () => {
    const f = await customerReviewMaterialsFixture()
    await f.revise.execute(f.context, f.revisionInput())
    const link = await f.evaluate.execute(f.context, f.evaluationInput())
    f.state.runs[0] = { ...f.state.runs[0]!, resultHash: 'f'.repeat(64) }
    await expect(f.evaluate.read(f.context, f.scope, f.initial.id, link.id)).rejects.toMatchObject({
      code: 'INTEGRITY_VIOLATION',
    })
  })
  it('익명 행위자와 새 서비스·기간으로 기존 customer review를 바꾸는 명령을 거부한다', async () => {
    const f = await customerReviewMaterialsFixture()
    await expect(
      f.revise.execute({ ...f.context, actor: { kind: 'anonymous' } }, f.revisionInput()),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' })
    await f.revise.execute(f.context, f.revisionInput())
    await expect(
      f.revise.execute(f.context, {
        ...f.revisionInput(),
        period: { ...f.period, end: '2026-12-01T00:00:00Z' },
      }),
    ).rejects.toMatchObject({ code: 'COMPARISON_SCOPE_MISMATCH' })
  })
})

describe('J08 HTTP 멱등 replay용 native guard', () => {
  it('기존 자료 명령의 same-tx replay를 검증하며 새 저장·감사를 하지 않는다', async () => {
    const f = await customerReviewMaterialsFixture(),
      input = f.revisionInput([f.material(['qualityPopulation'])])
    await f.revise.execute(f.context, input)
    await f.dependencies.unitOfWork.run((tx) => f.revise.authorizeReplay(f.context, input, tx))
    expect(f.state.revisions).toHaveLength(1)
    expect(f.state.audit).toHaveLength(1)
    f.state.processRights = false
    await expect(
      f.dependencies.unitOfWork.run((tx) => f.revise.authorizeReplay(f.context, input, tx)),
    ).rejects.toThrow()
  })
  it('기존 평가 replay에서 engine을 반복 호출하지 않고 native run을 대사한다', async () => {
    const f = await customerReviewMaterialsFixture()
    await f.revise.execute(f.context, f.revisionInput())
    const input = f.evaluationInput()
    await f.evaluate.execute(f.context, input)
    await f.dependencies.unitOfWork.run((tx) => f.evaluate.authorizeReplay(f.context, input, tx))
    expect(f.state.freezeCalls).toBe(1)
    expect(f.state.links).toHaveLength(1)
  })
  it('native 명령 없는 generic replay는 새 저장을 수행하지 않고 거부한다', async () => {
    const f = await customerReviewMaterialsFixture(),
      input = f.revisionInput()
    await expect(
      f.dependencies.unitOfWork.run((tx) => f.revise.authorizeReplay(f.context, input, tx)),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    expect(f.state.revisions).toEqual([])
  })
  it('generic replay의 다른 body도 native request hash 충돌로 거부한다', async () => {
    const f = await customerReviewMaterialsFixture(),
      input = f.revisionInput()
    await f.revise.execute(f.context, input)
    await expect(
      f.dependencies.unitOfWork.run((tx) =>
        f.revise.authorizeReplay(f.context, { ...input, serviceId: randomUUID() }, tx),
      ),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' })
  })
})

describe('J08 같은 필드의 typed 의미 충돌', () => {
  it('같은 요구 필드에 서로 다른 의미 값 hash를 연결하면 거부한다', async () => {
    const f = await customerReviewMaterialsFixture(),
      a = f.material(['qualityPopulation']),
      b = f.material(['qualityPopulation'])
    f.state.materials[1] = {
      ...b,
      providedFields: b.providedFields.map((p) => ({ ...p, valueHash: 'b'.repeat(64) })),
    }
    await expect(f.revise.execute(f.context, f.revisionInput([a, b]))).rejects.toThrow()
    expect(f.state.revisions).toEqual([])
  })
})

describe('J08 외부 보호 mutation과 동일 transaction', () => {
  it('미커밋 자료는 fresh snapshot에 노출하지 않고 같은 외부 tx로 저장한다', async () => {
    const f = await customerReviewMaterialsFixture(),
      input = f.revisionInput([f.material(['qualityPopulation'])])
    const r = await f.dependencies.unitOfWork.run(async (tx) => {
      const result = await f.revise.execute(f.context, input, tx)
      expect(f.state.revisions).toEqual([])
      return result
    })
    expect(f.state.revisions).toHaveLength(1)
    expect(await f.revise.authorizeResponse(f.context, f.scope, f.initial.id, r.id)).toEqual(r)
  })
  it('외부 멱등 완료 실패도 revision·head·native 명령·감사를 rollback한다', async () => {
    const f = await customerReviewMaterialsFixture(),
      input = f.revisionInput([f.material(['qualityPopulation'])])
    await expect(
      f.dependencies.unitOfWork.run(async (tx) => {
        await f.revise.execute(f.context, input, tx)
        throw new Error('mock outer idempotency failure')
      }),
    ).rejects.toThrow()
    expect(f.state.revisions).toEqual([])
    expect(f.state.audit).toEqual([])
    expect(f.state.commands).toEqual([])
    expect(f.state.head.generation).toBe(0)
  })
  it('새 run과 link는 외부 tx를 공유하고 commit 뒤 actual 저장 문서를 검사한다', async () => {
    const f = await customerReviewMaterialsFixture()
    await f.revise.execute(f.context, f.revisionInput([f.material(['qualityPopulation'])]))
    const link = await f.dependencies.unitOfWork.run(async (tx) => {
      const result = await f.evaluate.execute(f.context, f.evaluationInput(), tx)
      expect(f.state.links).toEqual([])
      expect(f.state.runs).toEqual([])
      return result
    })
    expect(await f.evaluate.authorizeResponse(f.context, f.scope, f.initial.id, link.id)).toEqual(
      link,
    )
  })
  it('외부 평가 tx 실패 시 새 engine run과 link·명령·감사가 rollback한다', async () => {
    const f = await customerReviewMaterialsFixture()
    await f.revise.execute(f.context, f.revisionInput())
    const before = canonicalJson(f.state.audit)
    await expect(
      f.dependencies.unitOfWork.run(async (tx) => {
        await f.evaluate.execute(f.context, f.evaluationInput(), tx)
        throw new Error('mock outer idempotency failure')
      }),
    ).rejects.toThrow()
    expect(f.state.links).toEqual([])
    expect(f.state.runs).toEqual([])
    expect(f.state.commands).toHaveLength(1)
    expect(canonicalJson(f.state.audit)).toBe(before)
  })
  it('commit 뒤 처리 권리 회수는 성공 응답 hook을 차단하고 read-only 문서는 유지한다', async () => {
    const f = await customerReviewMaterialsFixture()
    await f.revise.execute(f.context, f.revisionInput([f.material(['qualityPopulation'])]))
    const link = await f.evaluate.execute(f.context, f.evaluationInput())
    f.state.processRights = false
    await expect(
      f.evaluate.authorizeResponse(f.context, f.scope, f.initial.id, link.id),
    ).rejects.toThrow()
    expect(await f.evaluate.read(f.context, f.scope, f.initial.id, link.id)).toEqual(link)
  })
})
