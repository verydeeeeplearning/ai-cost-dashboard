import type {
  DocumentExporter,
  ExportedFile,
  ResultExporter,
} from '@/application/ports/result-exporter'
import { resultTableFromDocument } from '@/application/platform/calculation/result-table'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { withProjectTransaction } from '../projects/project-context'
import { completedDocument, requireRun } from './calculation-context'

export interface ExportStoredRunDependencies {
  readonly unitOfWork: UnitOfWork<ProjectTransactionalPorts>
  readonly csv: ResultExporter
  readonly json: DocumentExporter
}
/** U41: 파일 변환에는 저장 문서만 사용하며, 현재 가격이나 엔진을 호출하지 않는다. */
export class ExportStoredRun {
  constructor(private readonly dependencies: ExportStoredRunDependencies) {}
  execute(context: RequestContext, id: string, format: 'json' | 'csv'): Promise<ExportedFile> {
    return withProjectTransaction(
      this.dependencies.unitOfWork,
      null,
      context,
      false,
      async (tx) => {
        const { run } = await requireRun(tx, context, id)
        if (format !== 'json' && format !== 'csv') throw new PlatformError('VALIDATION_FAILED')
        const document = completedDocument(run)
        const name = `ai-cost-${document.record.runId}`
        return format === 'json'
          ? this.dependencies.json.exportDocument(document, name)
          : this.dependencies.csv.exportTable(resultTableFromDocument(document), name)
      },
    )
  }
}
