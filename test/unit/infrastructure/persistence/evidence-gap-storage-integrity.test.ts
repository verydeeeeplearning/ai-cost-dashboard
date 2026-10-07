import { describe, expect, it, vi } from 'vitest'
import { PgDialect } from 'drizzle-orm/pg-core'
import type { SQL } from 'drizzle-orm'
import { DrizzleEnterpriseEvidenceRepository } from '@/infrastructure/db/repositories/enterprise-evidence-repository'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import { enterpriseEvidenceScopeKey } from '@/domain/enterprise/evidence-source'
import {
  evidenceSource,
  evidenceRights,
  evidenceCapture,
  evidenceRevision,
  evidenceAvailable,
  evidenceIdentity,
  evidenceContext,
  evidenceId,
  evidenceBytes,
  EVIDENCE_TIME,
  fixedEvidenceRevision,
} from '../../../support/enterprise-evidence'

type Row = Record<string, unknown>
/** 실제 저장소/strict reader에 장애 행을 제공한다. SQL 제약을 끄거나 실제 DB 행을 손상시키지 않는다. */
function setup() {
  const scope = {
    scope_key: enterpriseEvidenceScopeKey(evidenceContext),
    organization_id:
      evidenceContext.scope === 'organization' ? evidenceContext.organizationId : null,
    data_mode: 'customer',
  }
  const revision = (
    value:
      | typeof evidenceSource
      | typeof evidenceRights
      | typeof evidenceCapture
      | typeof evidenceRevision
      | typeof evidenceAvailable,
  ): Row => ({
    ...scope,
    id: value.id,
    entity_id: value.entityId,
    revision_no: value.revisionNo,
    parent_revision_id: value.parentRevisionId,
    schema_version: value.schemaVersion,
    payload_hash: value.payloadHash,
    payload: structuredClone(value),
    created_at: new Date(value.createdAt),
    created_by: value.createdBy,
  })
  const source: Row = {
    ...revision(evidenceSource),
    source_kind: evidenceSource.sourceKind,
    catalog_source_id: null,
    catalog_scope_key: null,
  }
  const rights: Row = {
    ...revision(evidenceRights),
    source_revision_id: evidenceSource.id,
    source_kind: evidenceSource.sourceKind,
  }
  const capture: Row = {
    ...revision(evidenceCapture),
    source_revision_id: evidenceSource.id,
    rights_revision_id: evidenceRights.id,
    capture_mode: 'stored',
    storage_kind: 'native',
    blob_id: evidenceCapture.id,
    catalog_evidence_id: null,
    catalog_scope_key: null,
    raw_bytes_hash: evidenceCapture.capture.rawBytesHash,
    byte_length: evidenceBytes.byteLength,
  }
  const evidence: Row = {
    ...revision(evidenceRevision),
    source_revision_id: evidenceSource.id,
    capture_revision_id: evidenceCapture.id,
    rights_revision_id: evidenceRights.id,
    source_kind: 'telemetry',
    synthetic_dependency: true,
    reference_revision_id: null,
    reference_scope_key: null,
  }
  const state: Row = {
    ...revision(evidenceAvailable),
    source_revision_id: evidenceSource.id,
    state: 'available',
    replacement_revision_id: null,
  }
  const control: Row = {
    ...scope,
    source_revision_id: evidenceSource.id,
    current_rights_revision_id: evidenceRights.id,
    rights_generation: 1,
    current_state_revision_id: evidenceAvailable.id,
    state_generation: 1,
    state: 'available',
  }
  const identity: Row = {
    ...scope,
    id: evidenceSource.entityId,
    current_revision_id: evidenceSource.id,
    generation: 1,
    created_at: new Date(EVIDENCE_TIME),
    updated_at: new Date(EVIDENCE_TIME),
    created_by: evidenceIdentity.createdBy,
  }
  const body: Row = {
    id: evidenceCapture.id,
    raw_bytes: evidenceBytes,
    raw_bytes_hash: evidenceCapture.capture.rawBytesHash,
    byte_length: evidenceBytes.byteLength,
  }
  const rows: Record<string, Row[]> = {
    enterprise_evidence_source_revisions: [source],
    enterprise_evidence_rights_revisions: [rights],
    enterprise_evidence_capture_revisions: [capture],
    enterprise_evidence_revisions: [evidence],
    enterprise_evidence_source_states: [state],
    enterprise_evidence_source_controls: [control],
    enterprise_evidence_sources: [identity],
    enterprise_evidence_raw_blobs: [body],
  }
  const dialect = new PgDialect(),
    statements: string[] = []
  const execute = vi.fn(async (statement: SQL) => {
    const sql = dialect.sqlToQuery(statement).sql
    statements.push(sql)
    if (!sql.startsWith('select')) throw new Error('시험 DB 포트는 쓰기를 지원하지 않습니다.')
    const table = /from\s+"?([a-z_]+)"?/.exec(sql)?.[1]
    return { rows: table ? (rows[table] ?? []) : [] }
  })
  const repo = new DrizzleEnterpriseEvidenceRepository({ execute } as unknown as PlatformDatabase)
  return {
    repo,
    rows,
    source,
    rights,
    capture,
    evidence,
    state,
    control,
    identity,
    body,
    revision,
    execute,
    statements,
  }
}
describe('evidence-gap: strict 저장소가 장애 행·고정 사슬 모순을 거부한다', () => {
  it('정상 fixture의 source·rights·capture·evidence와 원문을 실제 reader로 복원한다', async () => {
    const f = setup()
    expect(await f.repo.getSourceRevision(evidenceContext, evidenceSource.id)).toEqual(
      evidenceSource,
    )
    expect(await f.repo.getRightsRevision(evidenceContext, evidenceRights.id)).toEqual(
      evidenceRights,
    )
    expect(await f.repo.getCapture(evidenceContext, evidenceCapture.id)).toEqual(evidenceCapture)
    expect(await f.repo.getEvidence(evidenceContext, evidenceRevision.id)).toEqual(evidenceRevision)
    expect(
      await f.repo.readCaptureBytes(evidenceContext, evidenceCapture.id, EVIDENCE_TIME),
    ).toEqual(evidenceBytes)
    expect(f.statements.every((sql) => sql.startsWith('select'))).toBe(true)
  })
  it.each([
    'invalid_payload',
    'row_identity',
    'payload_hash',
    'source_column',
    'identity_scope',
    'dangling_head',
    'rights_source',
    'state_column',
    'control_generation',
    'capture_column',
    'missing_blob',
    'native_catalog_pointer',
    'native_location',
    'blob_hash',
    'blob_length',
    'evidence_column',
    'provenance_chain',
  ] as const)(
    '%s 오류는 원래 문서의 해시를 고쳐 반환하거나 원문을 다른 값으로 대신하지 않는다',
    async (fault) => {
      const f = setup()
      let read: () => Promise<unknown> = () =>
        f.repo.getSourceRevision(evidenceContext, evidenceSource.id)
      switch (fault) {
        case 'invalid_payload':
          f.source.payload = { ...evidenceSource, unexpected: 'secret' }
          break
        case 'row_identity':
          f.source.id = evidenceId(16900)
          break
        case 'payload_hash':
          f.source.payload_hash = 'f'.repeat(64)
          break
        case 'source_column':
          f.source.source_kind = 'user_assumption'
          break
        case 'identity_scope':
          f.identity.data_mode = 'demo'
          read = () => f.repo.getSource(evidenceContext, evidenceSource.entityId)
          break
        case 'dangling_head':
          f.rows.enterprise_evidence_source_revisions = []
          read = () => f.repo.getSource(evidenceContext, evidenceSource.entityId)
          break
        case 'rights_source':
          f.rows.enterprise_evidence_source_revisions = []
          read = () => f.repo.getRightsRevision(evidenceContext, evidenceRights.id)
          break
        case 'state_column':
          f.state.replacement_revision_id = evidenceId(16901)
          read = () => f.repo.getSourceState(evidenceContext, evidenceAvailable.id)
          break
        case 'control_generation':
          f.control.rights_generation = 2
          read = () => f.repo.getSourceControl(evidenceContext, evidenceSource.id)
          break
        case 'capture_column':
          f.capture.raw_bytes_hash = 'f'.repeat(64)
          read = () => f.repo.getCapture(evidenceContext, evidenceCapture.id)
          break
        case 'missing_blob':
          f.rows.enterprise_evidence_raw_blobs = []
          read = () => f.repo.getCapture(evidenceContext, evidenceCapture.id)
          break
        case 'native_catalog_pointer':
          f.capture.catalog_evidence_id = evidenceId(16902)
          read = () => f.repo.getCapture(evidenceContext, evidenceCapture.id)
          break
        case 'native_location': {
          const value = fixedEvidenceRevision({
            ...evidenceCapture,
            capture: { ...evidenceCapture.capture, storageLocation: 'native:incorrect' },
          })
          Object.assign(f.capture, f.revision(value))
          read = () => f.repo.getCapture(evidenceContext, evidenceCapture.id)
          break
        }
        case 'blob_hash':
          f.body.raw_bytes_hash = 'f'.repeat(64)
          read = () => f.repo.getCapture(evidenceContext, evidenceCapture.id)
          break
        case 'blob_length':
          f.body.byte_length = evidenceBytes.byteLength + 1
          read = () => f.repo.getCapture(evidenceContext, evidenceCapture.id)
          break
        case 'evidence_column':
          f.evidence.synthetic_dependency = false
          read = () => f.repo.getEvidence(evidenceContext, evidenceRevision.id)
          break
        case 'provenance_chain': {
          const value = fixedEvidenceRevision({
            ...evidenceRevision,
            provenance: { sourceKind: 'user_assumption' as const, syntheticDependency: true },
          })
          Object.assign(f.evidence, f.revision(value), { source_kind: 'user_assumption' })
          read = () => f.repo.getEvidence(evidenceContext, evidenceRevision.id)
          break
        }
      }
      const before = JSON.stringify(f.rows)
      await expect(read()).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
      expect(JSON.stringify(f.rows)).toBe(before)
      expect(f.statements.every((sql) => sql.startsWith('select'))).toBe(true)
    },
  )
  it('저장 경계 없이 초기 identity와 잘못된 hash를 저장하지 않는다', async () => {
    const f = setup(),
      writeRepo = new DrizzleEnterpriseEvidenceRepository(
        { execute: f.execute } as unknown as PlatformDatabase,
        true,
      )
    await expect(
      writeRepo.insertSource({
        ...evidenceIdentity,
        currentRevisionId: evidenceSource.id,
        generation: 1,
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(f.execute).not.toHaveBeenCalled()
    const revision = {
      ...evidenceSource,
      id: evidenceId(16903),
      parentRevisionId: evidenceSource.id,
      revisionNo: 2,
      payloadHash: 'f'.repeat(64),
    }
    await expect(
      writeRepo.saveSourceRevision(evidenceContext, {
        revision,
        expectedRevisionId: evidenceSource.id,
        expectedGeneration: 1,
      }),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    expect(f.statements.every((sql) => sql.startsWith('select'))).toBe(true)
  })
})
