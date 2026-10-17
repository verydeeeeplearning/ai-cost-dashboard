import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type {
  DecisionEvaluationOptionsDto,
  DecisionEvaluationOptionsQuery,
} from '@/application/enterprise/dtos/decision-evaluation-options'
import type {
  EvidenceTransferInputDto,
  EvidenceTransferSaveInputDto,
  EvidenceTransferPreviewDto,
  EvidenceTransferReceiptDto,
} from '@/application/enterprise/dtos/evidence-transfers'
import type {
  DecisionCaseFieldsDto,
  DecisionCaseViewDto,
  DecisionPreviewDto,
} from '@/application/enterprise/dtos/decisions'
import type {
  DecisionCaseListDto,
  DecisionEvaluationViewDto,
  DecisionFreezeInputDto,
  DecisionRecordDto,
  DecisionRecordInputDto,
} from '@/application/enterprise/dtos/decision-commands'
import { PlatformApiClient } from './platform-api-client'
import type {
  SupplyChainAnalysisRequest,
  SupplyChainFreezeRequest,
} from '@/application/enterprise/dtos/supply-chain-commands'
import type { DecisionAnalysisJobView } from '@/application/enterprise/dtos/decision-analysis-jobs'
import type { StoredSupplyChainEvaluation } from '@/application/enterprise/dtos/supply-chain-evaluation'
import {
  enterpriseId as id,
  enterprisePath,
  enterpriseCancellation as cancellation,
} from './enterprise-path'

const base = (scope: EnterpriseScopeDto) => enterprisePath(scope, 'decision-cases')

/** 고정 평가와 선택 기록은 분리하며, 화면이 보관한 기대 개정·요청 키를 그대로 보냅니다. */
export class EnterpriseDecisionApiClient {
  constructor(private readonly api: PlatformApiClient) {}
  listEvaluationOptions(
    scope: EnterpriseScopeDto,
    caseId: string,
    options: DecisionEvaluationOptionsQuery & { readonly signal?: AbortSignal } = {},
  ): Promise<DecisionEvaluationOptionsDto> {
    if (
      options.limit !== undefined &&
      (!Number.isSafeInteger(options.limit) || options.limit < 1 || options.limit > 50)
    )
      throw new TypeError('목록 한도는 1~50의 정수여야 합니다.')
    if (options.cursor !== undefined && (!options.cursor || options.cursor.length > 2048))
      throw new TypeError('목록 cursor를 확인해야 합니다.')
    const query = new URLSearchParams({ dataMode: scope.dataMode })
    if (options.caseRevisionId !== undefined)
      query.set('caseRevisionId', id(options.caseRevisionId))
    if (options.limit !== undefined) query.set('limit', String(options.limit))
    if (options.cursor !== undefined) query.set('cursor', options.cursor)
    return this.api.request(
      `${base(scope)}/${id(caseId)}/evaluation-options?${query}`,
      cancellation(options.signal),
    )
  }
  async enqueueSupplyChainAnalysis(
    scope: EnterpriseScopeDto,
    caseId: string,
    input: SupplyChainAnalysisRequest,
    idempotencyKey: string,
    signal?: AbortSignal,
  ): Promise<DecisionAnalysisJobView> {
    return this.api.request(`${base(scope)}/${id(caseId)}/supply-chain-analyses`, {
      method: 'POST',
      body: { ...input, dataMode: scope.dataMode },
      idempotencyKey,
      ...cancellation(signal),
    })
  }
  async freezeSupplyChainEvaluation(
    scope: EnterpriseScopeDto,
    caseId: string,
    input: SupplyChainFreezeRequest,
    idempotencyKey: string,
    signal?: AbortSignal,
  ): Promise<StoredSupplyChainEvaluation> {
    return this.api.request(`${base(scope)}/${id(caseId)}/evaluations/workflow/supply-chain`, {
      method: 'POST',
      body: { ...input, dataMode: scope.dataMode },
      idempotencyKey,
      ...cancellation(signal),
    })
  }

  previewEvidenceTransfer(
    scope: EnterpriseScopeDto,
    caseId: string,
    input: EvidenceTransferInputDto,
    signal?: AbortSignal,
  ): Promise<EvidenceTransferPreviewDto> {
    return this.api.request(`${base(scope)}/${id(caseId)}/evidence-transfers/preview`, {
      method: 'POST',
      body: { ...input, dataMode: scope.dataMode },
      ...cancellation(signal),
    })
  }
  saveEvidenceTransfer(
    scope: EnterpriseScopeDto,
    caseId: string,
    input: EvidenceTransferSaveInputDto,
    idempotencyKey: string,
    signal?: AbortSignal,
  ): Promise<EvidenceTransferReceiptDto> {
    return this.api.request(`${base(scope)}/${id(caseId)}/evidence-transfers`, {
      method: 'POST',
      body: { ...input, dataMode: scope.dataMode },
      idempotencyKey,
      ...cancellation(signal),
    })
  }

  async list(
    scope: EnterpriseScopeDto,
    options: {
      readonly limit?: number
      readonly cursor?: string
      readonly signal?: AbortSignal
    } = {},
  ): Promise<DecisionCaseListDto> {
    const query = new URLSearchParams({ dataMode: scope.dataMode })
    if (options.limit !== undefined) query.set('limit', String(options.limit))
    if (options.cursor !== undefined) query.set('cursor', options.cursor)
    return this.api.request(`${base(scope)}?${query}`, cancellation(options.signal))
  }

  async read(
    scope: EnterpriseScopeDto,
    caseId: string,
    options: { readonly revisionId?: string; readonly signal?: AbortSignal } = {},
  ): Promise<DecisionCaseViewDto> {
    const query = new URLSearchParams({ dataMode: scope.dataMode })
    if (options.revisionId !== undefined) query.set('revisionId', id(options.revisionId))
    return this.api.request(`${base(scope)}/${id(caseId)}?${query}`, cancellation(options.signal))
  }

  async create(
    scope: EnterpriseScopeDto,
    fields: DecisionCaseFieldsDto,
    idempotencyKey: string,
    signal?: AbortSignal,
  ): Promise<DecisionCaseViewDto> {
    return this.api.request(base(scope), {
      method: 'POST',
      body: { ...fields, dataMode: scope.dataMode },
      idempotencyKey,
      ...cancellation(signal),
    })
  }

  async revise(
    scope: EnterpriseScopeDto,
    caseId: string,
    input: {
      readonly fields: DecisionCaseFieldsDto
      readonly expectedRevisionId: string
      readonly expectedGeneration: number
    },
    idempotencyKey: string,
    signal?: AbortSignal,
  ): Promise<DecisionCaseViewDto> {
    return this.api.request(`${base(scope)}/${id(caseId)}/revisions`, {
      method: 'POST',
      body: {
        ...input.fields,
        dataMode: scope.dataMode,
        expectedRevisionId: id(input.expectedRevisionId),
        expectedGeneration: input.expectedGeneration,
      },
      idempotencyKey,
      ...cancellation(signal),
    })
  }

  async preview(
    scope: EnterpriseScopeDto,
    caseId: string,
    expectedCaseRevisionId: string,
    idempotencyKey: string,
    signal?: AbortSignal,
  ): Promise<DecisionPreviewDto> {
    return this.api.request(`${base(scope)}/${id(caseId)}/evaluations/preview`, {
      method: 'POST',
      body: { dataMode: scope.dataMode, expectedCaseRevisionId: id(expectedCaseRevisionId) },
      idempotencyKey,
      ...cancellation(signal),
    })
  }

  async freeze(
    scope: EnterpriseScopeDto,
    caseId: string,
    input: DecisionFreezeInputDto,
    idempotencyKey: string,
    signal?: AbortSignal,
  ): Promise<DecisionEvaluationViewDto> {
    return this.api.request(`${base(scope)}/${id(caseId)}/evaluations`, {
      method: 'POST',
      body: {
        ...input,
        dataMode: scope.dataMode,
        expectedCaseRevisionId: id(input.expectedCaseRevisionId),
      },
      idempotencyKey,
      ...cancellation(signal),
    })
  }

  async readEvaluation(
    scope: EnterpriseScopeDto,
    caseId: string,
    runId: string,
    signal?: AbortSignal,
  ): Promise<DecisionEvaluationViewDto> {
    return this.api.request(
      `${base(scope)}/${id(caseId)}/evaluations/${id(runId)}?dataMode=${scope.dataMode}`,
      cancellation(signal),
    )
  }

  async record(
    scope: EnterpriseScopeDto,
    caseId: string,
    input: DecisionRecordInputDto,
    idempotencyKey: string,
    signal?: AbortSignal,
  ): Promise<DecisionRecordDto> {
    return this.api.request(`${base(scope)}/${id(caseId)}/decisions`, {
      method: 'POST',
      body: {
        ...input,
        dataMode: scope.dataMode,
        expectedCaseRevisionId: id(input.expectedCaseRevisionId),
        evaluationRunId: id(input.evaluationRunId),
        expectedCurrentDecisionRecordId:
          input.expectedCurrentDecisionRecordId === null
            ? null
            : id(input.expectedCurrentDecisionRecordId),
        selectedAlternativeRevisionId:
          input.selectedAlternativeRevisionId === null
            ? null
            : id(input.selectedAlternativeRevisionId),
      },
      idempotencyKey,
      ...cancellation(signal),
    })
  }

  async readRecord(
    scope: EnterpriseScopeDto,
    caseId: string,
    recordId: string,
    signal?: AbortSignal,
  ): Promise<DecisionRecordDto> {
    return this.api.request(
      `${base(scope)}/${id(caseId)}/decisions/${id(recordId)}?dataMode=${scope.dataMode}`,
      cancellation(signal),
    )
  }
}
