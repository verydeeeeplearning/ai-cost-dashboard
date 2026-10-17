import { enterpriseEvidenceRetentionRoute } from '@/infrastructure/http/routes/enterprise-composition'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const GET = enterpriseEvidenceRetentionRoute('retentionRead')
export const POST = enterpriseEvidenceRetentionRoute('retentionRevise')
