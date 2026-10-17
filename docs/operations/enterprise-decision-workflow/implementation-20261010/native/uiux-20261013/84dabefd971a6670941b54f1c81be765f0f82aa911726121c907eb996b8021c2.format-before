import 'server-only'
import { PlatformError } from '@/application/platform/platform-errors'
import type { ResultDocumentDto } from '@/application/dtos/result-document'
import type { ResultDocument3 } from '@/application/tca/documents'
import type { DecisionEvaluationDocument } from '@/application/enterprise/dtos/decision-evaluation'
import type { PortfolioEvaluationDocument } from '@/application/enterprise/dtos/portfolio-evaluation'
import type { EconomicEvaluationResult1 } from '@/domain/enterprise/economic-evaluation'
import { parseResultDocument } from './result-document-schema'
import { parseTcaResultDocument } from './tca-result-schema'
import { parseEnterpriseDecisionEvaluationDocument } from './enterprise-evaluation-schema'
import { parsePortfolioEvaluationDocument } from './enterprise-portfolio-evaluation-schema'
import { parseEconomicEvaluationResult1 } from './economic-evaluation-schema'
import { parseDecisionWorkflowEvaluation } from './decision-workflow-evaluation-schema'
import type { DecisionWorkflowEvaluationDocument } from '@/application/enterprise/dtos/decision-workflow-evaluation'

/** 유한한 저장 문서 조합이다. 구형 결과1의 과거 엔진 문자열은 기존 reader에서 해석한다. */
export const ENTERPRISE_DOCUMENT_CONTRACTS = Object.freeze([
  {
    format: 'ai-cost-dashboard/decision-workflow-evaluation',
    version: 1,
    engineVersion: 'decision-workflow/1',
  },
  {
    format: 'ai-cost-dashboard/result',
    version: 1,
    inputVersions: [3, 4, 5],
    engineVersion: 'historical_legacy',
  },
  { format: 'ai-cost-dashboard/result', version: 2, inputVersions: [6], engineVersion: '2.0.0' },
  {
    format: 'ai-cost-dashboard/result',
    version: 3,
    inputVersions: [7],
    engineVersion: 'tca-1.0.0',
  },
  {
    format: 'ai-cost-dashboard/decision-evaluation',
    version: 1,
    engineVersion: 'enterprise-decision-1.0.0',
  },
  {
    format: 'ai-cost-dashboard/portfolio-evaluation',
    version: 1,
    engineVersion: 'enterprise-portfolio-1.0.0',
  },
  {
    format: 'ai-cost-dashboard/portfolio-evaluation',
    version: 2,
    engineVersion: 'enterprise-portfolio-2.0.0',
  },
  {
    format: 'ai-cost-dashboard/economic-evaluation',
    version: 1,
    engineVersion: 'enterprise-economic-1.0.0',
  },
] as const)
export type EnterpriseStoredDocument =
  | DecisionWorkflowEvaluationDocument
  | ResultDocumentDto
  | ResultDocument3
  | DecisionEvaluationDocument
  | PortfolioEvaluationDocument
  | EconomicEvaluationResult1
export function parseEnterpriseStoredDocument(raw: unknown): EnterpriseStoredDocument {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw))
    throw new PlatformError('INTEGRITY_VIOLATION')
  const header = raw as { format?: unknown; version?: unknown }
  if (header.format === 'ai-cost-dashboard/result') {
    if (header.version === 1 || header.version === 2) return parseResultDocument(raw)
    if (header.version === 3) return parseTcaResultDocument(raw)
  }
  if (header.format === 'ai-cost-dashboard/portfolio-evaluation' && header.version === 2)
    return parsePortfolioEvaluationDocument(raw)
  if (header.version === 1)
    switch (header.format) {
      case 'ai-cost-dashboard/decision-workflow-evaluation':
        return parseDecisionWorkflowEvaluation(raw)
      case 'ai-cost-dashboard/decision-evaluation':
        return parseEnterpriseDecisionEvaluationDocument(raw)
      case 'ai-cost-dashboard/portfolio-evaluation':
        return parsePortfolioEvaluationDocument(raw)
      case 'ai-cost-dashboard/economic-evaluation':
        return parseEconomicEvaluationResult1(raw)
    }
  throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
}
