import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import {
  PublicEvidenceTransfer,
  type PublicEvidenceTransferProps,
} from '@/app/enterprise/public-evidence-transfer'
import type {
  EvidenceTransferPreviewDto,
  EvidenceTransferReceiptDto,
} from '@/application/enterprise/dtos/evidence-transfers'
import { PlatformApiError } from '@/infrastructure/api-client/platform-api-client'
import {
  caseRevision,
  decisionScope as scope,
  uid,
} from '../../domain/enterprise/decision-fixtures'

const selection = {
  kind: 'model_endpoint' as const,
  performance: {
    sourceKey: 'epoch' as const,
    snapshotId: 'epoch-fixed',
    snapshotHash: 'a'.repeat(64),
  },
  catalog: {
    releaseId: 'release-fixed',
    modelId: 'alpha',
    sourceOptionId: 'api-balanced',
    priceRevisionId: uid(401),
  },
}
const preview: EvidenceTransferPreviewDto = {
  caseId: uid(3),
  caseRevisionId: caseRevision.id,
  generation: 1,
  requirementRevisionId: caseRevision.requirementRevisionId,
  selection,
  name: '고정 공개 후보',
  referenceManifestHash: 'b'.repeat(64),
  referenceManifest: [],
  conditions: [{ field: 'index', value: '0', unit: 'ECI' }],
  missingFields: ['customer_quality', 'tail_slo'],
  allowedConclusions: ['PUBLIC_REFERENCE_ONLY'],
  publicEvidence: [],
  selectionHash: 'c'.repeat(64),
  previewHash: 'd'.repeat(64),
  syntheticDependency: true,
  selectionStatus: 'draft_reference',
  eligibilityStatus: 'pending_validation',
  executionEligible: false,
  checks: (['quality', 'slo', 'capability', 'policy'] as const).map((condition) => ({
    condition,
    state: 'unknown',
    basis: 'unknown',
    reason: '회사 요구를 확인해야 합니다.',
  })),
  allowedActions: ['save_alternative_draft'],
}
const receipt: EvidenceTransferReceiptDto = {
  previewHash: preview.previewHash,
  selectionHash: preview.selectionHash,
  caseView: {
    decisionCase: {
      ...scope,
      id: uid(3),
      currentRevisionId: uid(50),
      generation: 2,
      archivedAt: null,
      createdAt: caseRevision.createdAt,
      updatedAt: caseRevision.createdAt,
      createdBy: uid(101),
    },
    revision: { ...caseRevision, id: uid(50), revisionNo: 2 },
    alternatives: [],
    currentDecisionRecordId: null,
  },
}
function fixture() {
  const previewEvidenceTransfer = vi.fn<
    PublicEvidenceTransferProps['api']['previewEvidenceTransfer']
  >(async () => preview)
  const saveEvidenceTransfer = vi.fn<PublicEvidenceTransferProps['api']['saveEvidenceTransfer']>(
    async () => receipt,
  )
  const onSaved = vi.fn(),
    onRefreshContext = vi.fn(),
    createIdempotencyKey = vi.fn(() => 'stable-transfer-key')
  const props: PublicEvidenceTransferProps = {
    api: { previewEvidenceTransfer, saveEvidenceTransfer },
    scope,
    caseId: uid(3),
    expectedCaseRevisionId: caseRevision.id,
    expectedGeneration: 1,
    requirementRevisionId: caseRevision.requirementRevisionId,
    identityKey: 'synthetic-user:read:write',
    canRead: true,
    canWrite: true,
    selection,
    onSaved,
    onRefreshContext,
    createIdempotencyKey,
  }
  return {
    props,
    previewEvidenceTransfer,
    saveEvidenceTransfer,
    onSaved,
    onRefreshContext,
    createIdempotencyKey,
  }
}
const previewButton = () => screen.getByRole('button', { name: '회사 조건 미리보기' })
const saveButton = () => screen.getByRole('button', { name: '대안 초안 저장' })
async function readPreview() {
  await userEvent.click(previewButton())
  await screen.findByText('고정 공개 후보')
}

describe('현재 안건의 공개 근거 전달', () => {
  it('공개 선택만으로 요청하지 않고 명시 preview는 4축 미확인과 원값0을 보존합니다', async () => {
    const f = fixture()
    render(<PublicEvidenceTransfer {...f.props} />)
    expect(f.previewEvidenceTransfer).not.toHaveBeenCalled()
    expect(f.saveEvidenceTransfer).not.toHaveBeenCalled()
    expect(saveButton()).toBeDisabled()
    await readPreview()
    expect(f.previewEvidenceTransfer).toHaveBeenCalledWith(
      scope,
      uid(3),
      {
        format: 'token-supply-chain/1',
        version: 1,
        expectedCaseRevisionId: caseRevision.id,
        requirementRevisionId: caseRevision.requirementRevisionId,
        selection,
      },
      expect.any(AbortSignal),
    )
    const checks = screen.getByRole('table', { name: '회사 요구 조건 확인' })
    expect(within(checks).getAllByText('미확인')).toHaveLength(8)
    expect(screen.getByText('0 ECI')).toBeVisible()
    expect(f.saveEvidenceTransfer).not.toHaveBeenCalled()
  })
  it('명시 저장은 고정 preview와 기대 개정만 보내며 성공 개정을 부모에 전달합니다', async () => {
    const f = fixture()
    render(<PublicEvidenceTransfer {...f.props} />)
    await readPreview()
    await userEvent.click(saveButton())
    await waitFor(() => expect(f.onSaved).toHaveBeenCalledWith(receipt))
    expect(f.saveEvidenceTransfer).toHaveBeenCalledWith(
      scope,
      uid(3),
      {
        format: 'token-supply-chain/1',
        version: 1,
        expectedCaseRevisionId: caseRevision.id,
        requirementRevisionId: caseRevision.requirementRevisionId,
        selection,
        expectedGeneration: 1,
        expectedPreviewHash: preview.previewHash,
      },
      'stable-transfer-key',
      expect.any(AbortSignal),
    )
    expect(saveButton()).toBeDisabled()
  })
  it('공개 원값과 low/high·median 조건은 회사 판정으로 바꾸거나 0을 누락하지 않습니다', async () => {
    const f = fixture()
    f.previewEvidenceTransfer.mockResolvedValue({
      ...preview,
      conditions: [],
      publicEvidence: [
        {
          id: 'raw-index',
          sourceKey: 'epoch',
          snapshotId: 'epoch-fixed',
          snapshotHash: 'a'.repeat(64),
          sourceRecordKey: 'alpha',
          metric: 'eci',
          value: '0',
          low: '-1',
          high: '1',
          unit: 'ECI',
          conditions: {},
          attribution: '합성 공개 원값',
          permittedUses: ['public_reference'],
        },
        {
          id: 'reference-price',
          sourceKey: 'aa-reference-price',
          snapshotId: 'aa-fixed',
          snapshotHash: 'e'.repeat(64),
          sourceRecordKey: 'alpha-reference',
          metric: 'reference_price',
          value: null,
          low: '0',
          high: null,
          unit: 'USD/1M token',
          conditions: { statistic: 'median', priceBasis: 'aa_reference_median' },
          attribution: '합성 참고 가격',
          permittedUses: ['public_reference'],
        },
      ],
    })
    render(<PublicEvidenceTransfer {...f.props} />)
    await readPreview()
    const raw = screen.getByRole('table', { name: '고정 공개 원값' })
    expect(within(raw).getAllByText('0')).toHaveLength(2)
    expect(within(raw).getByText('-1')).toBeVisible()
    expect(within(raw).getByText('statistic: median')).toBeVisible()
    expect(within(raw).getAllByText('미확인')).toHaveLength(2)
    expect(
      within(screen.getByRole('table', { name: '회사 요구 조건 확인' })).getAllByText('미확인'),
    ).toHaveLength(8)
  })
  it('출처 선택이 바뀌면 이전 preview 응답을 버리고 요청을 취소합니다', async () => {
    const f = fixture()
    let finish!: (value: EvidenceTransferPreviewDto) => void
    f.previewEvidenceTransfer.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    const ui = render(<PublicEvidenceTransfer {...f.props} />)
    await userEvent.click(previewButton())
    const signal = f.previewEvidenceTransfer.mock.calls[0]![3]!
    ui.rerender(
      <PublicEvidenceTransfer
        {...f.props}
        selection={{
          kind: 'gpu_recipe',
          benchmark: {
            snapshotId: 'gpu-fixed',
            contentHash: 'e'.repeat(64),
            modelKey: 'model',
            scenarioId: '8k/1k',
            precision: 'FP8',
            hardwareId: 'h100',
            curveId: 'fixed-curve',
          },
          price: null,
        }}
      />,
    )
    expect(signal.aborted).toBe(true)
    await act(async () => finish(preview))
    expect(screen.queryByText('고정 공개 후보')).not.toBeInTheDocument()
    expect(saveButton()).toBeDisabled()
  })
  it('권한 회수는 이전 화면을 비우고 늦은 저장 성공을 현재 부모에 전달하지 않습니다', async () => {
    const f = fixture()
    let finish!: (value: EvidenceTransferReceiptDto) => void
    f.saveEvidenceTransfer.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    const ui = render(<PublicEvidenceTransfer {...f.props} />)
    await readPreview()
    await userEvent.click(saveButton())
    const signal = f.saveEvidenceTransfer.mock.calls[0]![4]!
    ui.rerender(<PublicEvidenceTransfer {...f.props} canRead={false} canWrite={false} />)
    expect(signal.aborted).toBe(true)
    expect(screen.queryByText('고정 공개 후보')).not.toBeInTheDocument()
    await act(async () => finish(receipt))
    expect(f.onSaved).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: '대안 초안 저장' })).not.toBeInTheDocument()
  })
  it('409는 공개 선택과 조회 내용을 보존하고 현재 안건 재확인을 요청합니다', async () => {
    const f = fixture()
    f.saveEvidenceTransfer.mockRejectedValue(
      new PlatformApiError(409, { code: 'CONFLICT', message: '안건이 바뀌었습니다.' }),
    )
    render(<PublicEvidenceTransfer {...f.props} />)
    await readPreview()
    await userEvent.click(saveButton())
    expect(await screen.findByRole('alert')).toHaveTextContent('안건이 바뀌었습니다.')
    expect(screen.getByText('고정 공개 후보')).toBeVisible()
    expect(saveButton()).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: '안건 새로 확인' }))
    expect(f.onRefreshContext).toHaveBeenCalledTimes(1)
    expect(f.previewEvidenceTransfer).toHaveBeenCalledTimes(1)
    expect(f.onSaved).not.toHaveBeenCalled()
  })
  it('완료 미확인 재시도는 같은 저장 본문과 멱등 키를 사용합니다', async () => {
    const f = fixture()
    f.saveEvidenceTransfer.mockRejectedValueOnce(new TypeError('응답을 받지 못했습니다.'))
    render(<PublicEvidenceTransfer {...f.props} />)
    await readPreview()
    await userEvent.click(saveButton())
    await screen.findByRole('alert')
    await userEvent.click(saveButton())
    await waitFor(() => expect(f.onSaved).toHaveBeenCalledTimes(1))
    expect(f.createIdempotencyKey).toHaveBeenCalledTimes(1)
    expect(f.saveEvidenceTransfer.mock.calls[0]![2]).toEqual(
      f.saveEvidenceTransfer.mock.calls[1]![2],
    )
    expect(f.saveEvidenceTransfer.mock.calls.map((call) => call[3])).toEqual([
      'stable-transfer-key',
      'stable-transfer-key',
    ])
  })
  it('같은 동작의 중복 클릭은 저장 한 번으로 제한합니다', async () => {
    const f = fixture()
    let finish!: (value: EvidenceTransferReceiptDto) => void
    f.saveEvidenceTransfer.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    render(<PublicEvidenceTransfer {...f.props} />)
    await readPreview()
    const button = saveButton()
    act(() => {
      fireEvent.click(button)
      fireEvent.click(button)
    })
    expect(f.saveEvidenceTransfer).toHaveBeenCalledTimes(1)
    await act(async () => finish(receipt))
    expect(f.onSaved).toHaveBeenCalledTimes(1)
  })
  it('권한을 다시 얻어도 이전 권한의 preview를 캐시로 복원하지 않습니다', async () => {
    const f = fixture()
    const ui = render(<PublicEvidenceTransfer {...f.props} />)
    await readPreview()
    ui.rerender(<PublicEvidenceTransfer {...f.props} canWrite={false} />)
    ui.rerender(<PublicEvidenceTransfer {...f.props} />)
    expect(screen.queryByText('고정 공개 후보')).not.toBeInTheDocument()
    expect(saveButton()).toBeDisabled()
    expect(f.previewEvidenceTransfer).toHaveBeenCalledTimes(1)
  })
})
