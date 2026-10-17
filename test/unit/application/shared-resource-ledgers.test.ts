import { requireTcaLedgerReadAccess } from '@/application/tca/ledger-read-access'
import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { SharedResourceLedgerCommands } from '@/application/tca/shared-resource-ledger-commands'
import {
  materializeSharedResourceCostLine,
  verifySharedResourceCostLine,
} from '@/application/tca/shared-resource-allocation-source'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { enterpriseRevisionHash } from '@/application/enterprise/revision-hash'
import { PlatformError } from '@/application/platform/platform-errors'
import { evaluateCostLedger } from '@/domain/tca/cost-ledger'
import { unknownCost, calculatedCost } from '@/domain/value-objects/cost-value'
import {
  sharedFixture,
  sharedId,
  sharedMoney,
  sharedScope,
} from '../../support/shared-resource-allocation-fixture'
import { createSharedResourceMemoryFixture } from '../../support/shared-resource-memory'
const hasher = { sha256Hex: async (v: string) => createHash('sha256').update(v).digest('hex') }
const metadata = {
  id: sharedId(70),
  entityId: sharedId(71),
  revisionNo: 1,
  parentRevisionId: null,
  schemaVersion: 1,
  payloadHash: '0'.repeat(64),
  createdAt: '2026-10-09T00:00:00Z',
  createdBy: sharedId(2),
}

describe('공유 자원에서 native 서비스 TC 원장으로 채택', () => {
  it('원금 전체 대신 서비스 몫 120만원만 native 합계에 들어간다', async () => {
    const f = sharedFixture(),
      line = await materializeSharedResourceCostLine(f, f.boundary, metadata, hasher)
    const ledger = { ...sharedScope, ...metadata, boundaryRevisionId: f.boundary.id, lines: [line] }
    expect(evaluateCostLedger(f.boundary, ledger).total).toEqual(
      calculatedCost(sharedMoney('1200000')),
    )
    expect(line.economicEventId).toBe(f.pool.costLines[0]!.economicEventId)
    expect(line.scope).toEqual({
      kind: 'shared_pool',
      resourceId: f.pool.entityId,
      resourceRevisionId: f.pool.id,
    })
    expect(line.evidenceLevel).toBe('assumed')
    expect(
      await verifySharedResourceCostLine(
        createSharedResourceMemoryFixture().tx,
        f.boundary,
        line,
        hasher,
      ),
    ).toBeTruthy()
  })
  it.each(['amount', 'event', 'period', 'weight-tag', 'scope', 'duplicate-tag', 'hash'])(
    '고정 원천과 다른 %s 위조를 거부한다',
    async (kind) => {
      const f = sharedFixture(),
        line = await materializeSharedResourceCostLine(f, f.boundary, metadata, hasher)
      const forged =
        kind === 'amount'
          ? { ...line, originalAmount: calculatedCost(sharedMoney('2000000')) }
          : kind === 'event'
            ? { ...line, economicEventId: sharedId(98) }
            : kind === 'period'
              ? { ...line, servicePeriod: { ...line.servicePeriod, end: '2026-12-01T00:00:00Z' } }
              : kind === 'weight-tag'
                ? { ...line, tags: [line.tags[0]!.replace(f.allocation.id, sharedId(98))] }
                : kind === 'scope'
                  ? {
                      ...line,
                      scope: {
                        kind: 'shared_pool' as const,
                        resourceId: sharedId(98),
                        resourceRevisionId: f.pool.id,
                      },
                    }
                  : kind === 'duplicate-tag'
                    ? { ...line, tags: [...line.tags, line.tags[0]!] }
                    : { ...line, payloadHash: '1'.repeat(64) }
      await expect(
        verifySharedResourceCostLine(
          createSharedResourceMemoryFixture().tx,
          f.boundary,
          forged,
          hasher,
        ),
      ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    },
  )
  it('EE-CALC-02: 같은 원 사건의 원금/추정 행을 서비스 몫과 동시에 더하지 않는다', async () => {
    const f = sharedFixture(),
      line = await materializeSharedResourceCostLine(f, f.boundary, metadata, hasher)
    const parent = {
      ...line,
      id: sharedId(98),
      entityId: sharedId(99),
      sourceLineKey: 'duplicate-original',
      originalAmount: calculatedCost(sharedMoney('2000000')),
    }
    expect(() =>
      evaluateCostLedger(f.boundary, {
        ...sharedScope,
        ...metadata,
        boundaryRevisionId: f.boundary.id,
        lines: [line, parent],
      }),
    ).toThrow()
    const forged = { ...line, originalAmount: calculatedCost(sharedMoney('2000000')) }
    const rehashed = { ...forged, payloadHash: await enterpriseRevisionHash(forged, hasher) }
    await expect(
      verifySharedResourceCostLine(
        createSharedResourceMemoryFixture().tx,
        f.boundary,
        rehashed,
        hasher,
      ),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
  it.each(['policy', 'target', 'currency', 'period', 'basis', 'category'])(
    '경계 %s 불일치를 거부한다',
    async (kind) => {
      const f = sharedFixture()
      const boundary =
        kind === 'policy'
          ? { ...f.boundary, allocationPolicyRevisionId: sharedId(99) }
          : kind === 'target'
            ? {
                ...f.boundary,
                target: { type: 'project' as const, projectId: sharedId(99), workloadIds: [] },
              }
            : kind === 'currency'
              ? { ...f.boundary, reportingCurrency: 'USD' }
              : kind === 'period'
                ? { ...f.boundary, period: { ...f.boundary.period, end: '2026-12-01T00:00:00Z' } }
                : kind === 'basis'
                  ? { ...f.boundary, recognitionBasis: 'nominal_cash' as const }
                  : {
                      ...f.boundary,
                      categoryScope: f.boundary.categoryScope.map((row) => ({
                        ...row,
                        status: 'excluded' as const,
                        reason: '제외',
                      })),
                    }
      await expect(
        materializeSharedResourceCostLine(f, boundary, metadata, hasher),
      ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    },
  )
  it('조직 보고 원천을 E02 고정 연결 없이 수동 가정으로 바꾸지 않는다', async () => {
    const f = sharedFixture(),
      pool = {
        ...f.pool,
        costLines: [
          {
            ...f.pool.costLines[0]!,
            provenance: { sourceKind: 'organization_invoice' as const, syntheticDependency: false },
          },
        ],
      }
    await expect(
      materializeSharedResourceCostLine({ ...f, pool }, f.boundary, metadata, hasher),
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_SCHEMA_VERSION' })
  })
  it('현금일 없는 cash 원천은 임의 지급일을 넣지 않고 TC 미산정을 유지한다', async () => {
    const f = sharedFixture(),
      pool = {
        ...f.pool,
        costLines: [{ ...f.pool.costLines[0]!, recognitionBasis: 'cash' as const }],
      },
      boundary = { ...f.boundary, recognitionBasis: 'nominal_cash' as const }
    const line = await materializeSharedResourceCostLine({ ...f, pool }, boundary, metadata, hasher)
    expect(line.cashDate).toBeNull()
    expect(
      evaluateCostLedger(boundary, {
        ...sharedScope,
        ...metadata,
        boundaryRevisionId: boundary.id,
        lines: [line],
      }).total.status,
    ).toBe('unknown')
  })
  it('미산정 원금의 부분 몫은 native TC에서도 미산정이며 knownPartial만 보존한다', async () => {
    const f = sharedFixture(),
      pool = {
        ...f.pool,
        costLines: [
          {
            ...f.pool.costLines[0]!,
            cost: unknownCost('SOURCE_PARTIAL', ['invoice'], sharedMoney('2000000')),
          },
        ],
      }
    const line = await materializeSharedResourceCostLine(
      { ...f, pool },
      f.boundary,
      metadata,
      hasher,
    )
    expect(line.originalAmount).toEqual(
      unknownCost('SOURCE_PARTIAL', ['invoice'], sharedMoney('1200000')),
    )
  })
  it('보고 목적은 고정 배부 원장 조회를 허용하고 자료 권리 회수 후 거부합니다', async () => {
    const f = createSharedResourceMemoryFixture(),
      commands = new SharedResourceLedgerCommands(f.deps)
    const preview = await commands.preview(f.context, f.selection)
    const saved = await f.uow.run((tx) =>
      commands.save(
        f.context,
        { ...f.selection, previewFingerprint: preview.previewFingerprint },
        tx,
      ),
    )
    await requireTcaLedgerReadAccess(
      f.tx,
      f.context,
      f.fixed.boundary,
      saved.revision,
      hasher,
      'internal_report',
    )
    f.fail.access = true
    await expect(
      requireTcaLedgerReadAccess(
        f.tx,
        f.context,
        f.fixed.boundary,
        saved.revision,
        hasher,
        'internal_report',
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(f.state.audits).toHaveLength(1)
  })
  it('preview는 저장 없이 안정적이며 save/재조회에서 원금·미배분 대사를 함께 반환한다', async () => {
    const f = createSharedResourceMemoryFixture(),
      commands = new SharedResourceLedgerCommands(f.deps)
    const a = await commands.preview(f.context, f.selection),
      b = await commands.preview(f.context, f.selection)
    expect(a.previewFingerprint).toBe(b.previewFingerprint)
    expect(f.state.ledgers).toHaveLength(0)
    const saved = await f.uow.run((tx) =>
      commands.save(f.context, { ...f.selection, previewFingerprint: a.previewFingerprint }, tx),
    )
    expect(f.state.ledgers).toHaveLength(1)
    expect(f.state.lines).toHaveLength(1)
    expect(f.state.audits).toHaveLength(1)
    expect(saved.total.total).toEqual(calculatedCost(sharedMoney('1200000')))
    expect(saved.allocation.unallocated).toEqual(calculatedCost(sharedMoney('200000')))
    expect(await commands.read(f.context, sharedScope, saved.revision.id)).toEqual(
      expect.objectContaining({ revision: saved.revision, allocation: saved.allocation }),
    )
  })
  it.each(['stale', 'audit', 'cas', 'revoked', 'disabled'])(
    '%s 실패는 저장물과 감사 모두 롤백한다',
    async (kind) => {
      const f = createSharedResourceMemoryFixture(),
        commands = new SharedResourceLedgerCommands(f.deps)
      const preview = await commands.preview(f.context, f.selection)
      if (kind === 'audit') f.fail.audit = true
      if (kind === 'cas') f.fail.cas = true
      if (kind === 'revoked') f.fail.access = true
      const c =
        kind === 'disabled'
          ? new SharedResourceLedgerCommands({ ...f.deps, capabilities: enterpriseCapabilities() })
          : commands
      await expect(
        f.uow.run((tx) =>
          c.save(
            f.context,
            {
              ...f.selection,
              previewFingerprint: kind === 'stale' ? '1'.repeat(64) : preview.previewFingerprint,
            },
            tx,
          ),
        ),
      ).rejects.toBeInstanceOf(PlatformError)
      expect(f.state.ledgers).toHaveLength(0)
      expect(f.state.lines).toHaveLength(0)
      expect(f.state.audits).toHaveLength(0)
    },
  )
  it('snapshot 후 현재 권한 회수는 preview 민감 응답 전에 차단한다', async () => {
    const f = createSharedResourceMemoryFixture()
    f.deps.currentAccess.requireReadAccess = async () => {
      throw new PlatformError('FORBIDDEN')
    }
    await expect(
      new SharedResourceLedgerCommands(f.deps).preview(f.context, f.selection),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })
})
