import 'server-only'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import { readElectricityProof } from '@/application/enterprise/public-electricity-proof'
import {
  ELECTRICITY_PROFILE_METHOD,
  ELECTRICITY_TARIFF_METHOD,
} from '@/application/enterprise/public-electricity-fixed-inputs'
import { calculateHistoricalElectricityReference } from '@/domain/enterprise/historical-electricity-reference'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import { historicalElectricityReferencePolicy } from '@/infrastructure/enterprise/public-electricity-cost-access'
import { syntheticCompanyElectricityProfile } from '@/infrastructure/enterprise/synthetic-company-electricity-policy'
import { publicElectricityProfileCodec } from '@/infrastructure/persistence/public-electricity-profile-schema'
import { DrizzleEnterpriseEvidenceRepository } from './enterprise-evidence-repository'
import type { PlatformDatabase } from './platform-database'

/** 고정 본문의 정합성을 검증합니다. 현재 권리는 같은 transaction의 이용 guard가 검사합니다. */
export class DrizzleTcaPublicElectricityInputReader {
  constructor(private readonly database: PlatformDatabase) {}
  async validate(boundary: CostBoundaryRevision, lines: readonly CostLineRevision[]) {
    const repository = new DrizzleEnterpriseEvidenceRepository(this.database)
    const policy = historicalElectricityReferencePolicy()
    const fail = () => {
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
    for (const line of lines) {
      const proof = readElectricityProof(line.tags)
      if (!proof) continue
      const scope = {
        scope: 'organization' as const,
        organizationId: boundary.organizationId,
        dataMode: boundary.dataMode,
      }
      const profile = await repository.getEvidence(scope, proof.profile.evidenceId)
      const tariff = await repository.getEvidence({ scope: 'public' }, proof.tariff.evidenceId)
      if (
        !profile ||
        !tariff ||
        profile.payloadHash !== proof.profile.evidenceHash ||
        tariff.payloadHash !== proof.tariff.evidenceHash ||
        profile.method !== ELECTRICITY_PROFILE_METHOD ||
        tariff.method !== ELECTRICITY_TARIFF_METHOD ||
        tariff.measurementBoundary !== canonicalJson(policy.fixed)
      )
        fail()
      const publicCapture = await repository.getCapture(
        { scope: 'public' },
        tariff!.captureRevisionId,
      )
      const source = await repository.getSourceRevision(
        { scope: 'public' },
        tariff!.sourceRevisionId,
      )
      const bytes = await repository.readCaptureBytes(
        scope,
        profile!.captureRevisionId,
        line.createdAt,
      )
      if (
        !bytes ||
        publicCapture?.storage.kind !== 'native' ||
        publicCapture.capture.rawBytesHash !== policy.rawBytesHash ||
        source?.sourceSchemaVersion !== policy.sourceMarker
      )
        fail()
      const body = publicElectricityProfileCodec.parse(
        JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes!)),
      )
      const expected = syntheticCompanyElectricityProfile(body)
      const frame = calculateHistoricalElectricityReference({
        profile: body.input,
        reference: policy.reference,
        adoption: body.adoption,
      })
      if (
        canonicalJson(body) !== canonicalJson(expected) ||
        body.organizationId !== boundary.organizationId ||
        body.dataMode !== boundary.dataMode ||
        boundary.target.type !== 'service' ||
        boundary.target.serviceId !== body.serviceId ||
        boundary.target.serviceRevisionId !== body.serviceRevisionId ||
        canonicalJson(boundary.period) !== canonicalJson(body.period) ||
        line.origin !== 'manual_assumption' ||
        line.evidenceLevel !== 'mixed' ||
        line.categoryId !== 'facility_energy' ||
        line.legacyComponent !== 'facility' ||
        line.sourceLineKey !== `historical-electricity:${body.alternativeRevisionId}` ||
        canonicalJson(line.originalAmount) !== canonicalJson(frame.serviceCost) ||
        !frame.materializable ||
        line.evidence.length !== 2 ||
        !line.evidence.some((e) => e.revisionId === profile!.id) ||
        !line.evidence.some((e) => e.revisionId === tariff!.id) ||
        line.fx !== null ||
        line.rate !== null ||
        line.quantity !== null ||
        line.cashDate !== null ||
        !line.provenance.syntheticDependency
      )
        fail()
    }
  }
}
