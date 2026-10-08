import 'server-only'
import type {
  EvidenceRetentionUnitOfWork,
  EvidenceRetentionWritePorts,
  EvidenceRetentionReadPorts,
} from '@/application/enterprise/ports/evidence-retention'
import { DrizzleEnterpriseEvidenceRepository } from './repositories/enterprise-evidence-repository'
import { DrizzleEvidenceRetentionRepository } from './repositories/evidence-retention-repository'
import { DrizzleEnterpriseEvidenceAccessReader } from './repositories/enterprise-evidence-access-reader'
import { DrizzleEnterpriseCurrentAccessReader } from './repositories/enterprise-current-access-reader'
import { DrizzleAuditLog } from './repositories/audit-log'
import { DrizzleIdempotencyStore } from './repositories/idempotency-store'
import type { PlatformDatabase } from './repositories/platform-database'
export class DrizzleEvidenceRetentionUnitOfWork implements EvidenceRetentionUnitOfWork {
  constructor(private readonly database: PlatformDatabase) {}
  run<T>(work: (ports: EvidenceRetentionWritePorts) => Promise<T>): Promise<T> {
    return this.database.transaction(
      (raw) => {
        const db = raw as unknown as PlatformDatabase
        return work({
          retention: new DrizzleEvidenceRetentionRepository(db, true),
          evidence: new DrizzleEnterpriseEvidenceRepository(db, true),
          evidenceAccess: new DrizzleEnterpriseEvidenceAccessReader(db, true),
          audit: new DrizzleAuditLog(db),
          idempotency: new DrizzleIdempotencyStore(db),
        })
      },
      { isolationLevel: 'repeatable read' },
    )
  }
  readSnapshot<T>(work: (ports: EvidenceRetentionReadPorts) => Promise<T>): Promise<T> {
    return this.database.transaction(
      (raw) => {
        const db = raw as unknown as PlatformDatabase
        return work({
          retention: new DrizzleEvidenceRetentionRepository(db),
          currentAccess: new DrizzleEnterpriseCurrentAccessReader(db),
          evidence: new DrizzleEnterpriseEvidenceRepository(db),
        })
      },
      { isolationLevel: 'repeatable read', accessMode: 'read only' },
    )
  }
}
