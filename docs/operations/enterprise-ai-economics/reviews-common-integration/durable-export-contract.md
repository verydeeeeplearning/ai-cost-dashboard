# 출력 저장 공통 계약

2026-10-07 기준선 d367d566 위 공통 `enterprise-review-export.ts`를 고정했다. 후속 통합에서 별도 UoW/repository/0037/command/factory/3Next/strict backup을 연결하고 실제 저장·HTTP·복원·Chromium42시험을 통과했다. [정확 증거와 API](../durable-review-exports/README.md)를 따른다. 새 저장 endpoint의 브라우저·로컬 공유·전체 수용 완료는 별도다.

- 공통 포트 키는 `reviewExports`다. read는 getById/getByCommand, write는 full repository다. 별도 ExportUnitOfWork는 run/readSnapshot/writeSnapshot이며 기존 read-only ReviewUnitOfWork를 넓히지 않는다.
- Receipt는 서버 ID/actor/logicalCommandId/server canonical commandHash/기존 fixed ref·engine refs/projectionHash/contentHash/outputPolicy/artifactFormat/server storageReference/returnPosition/syntheticDependency/createdAt을 저장한다. version1/format literal을 대사한다. 원문·금액은 receipt·감사 metadata에 넣지 않는다. 실제 bytes는 별도 artifact storage다.
- 단일 저장 command는 renderer 작업 뒤 같은 write tx에서 현재 actor·source read/internal_report·원래 fixed ref/projectionHash를 재검사하고 receipt/artifact/audit/idempotency를 원자 저장한다. renderer 도중 권리 변경, 저장 실패, 감사 실패는 completed receipt를 남기지 않는다.
- GET receipt/download는 기존 인증·조직·자료 권리를 새 snapshot에서 확인하고 원본 bytes를 복원한다. full artifact의 권한을 회수하면 bytes를 내보내지 않는다. restricted artifact를 최신 권한으로 full로 확대하지 않는다. GET은 receipt/감사/멱등을 작성하지 않는다.
- MIME은 pdf 또는 UTF-8 CSV이며 최대10MiB다. sha256Bytes는 실제 bytes를 hash한다. 저장소는 metadata/payload/hash/4종 scope FK/실제 artifact hash를 strict 대사하고 불변·truncate 금지를 적용한다. 같은 actor/org/mode/logicalCommandId는 한 기록이다. 같은 logical ID의 다른 canonical commandHash는 409로 거부한다. logicalCommandId는 명령의 안정 ID이며 commandHash는 서버가 엄격한 요청 필드에서 계산한다.
- 통합 소유: numbered0037/journal/snapshot/schema index/strict backup/repository/UoW/command/factory/strict receipt schema/감사 연결/config/composition/Next wrappers. 기존 E05 read/PDF leaf는 보존하며 공통 projection·CSV 직렬화만 분리해 strict 복원과 재사용한다. 새 UI·공유 후속은 부모의 별도 배정을 따른다.
- 추가 실제 인증/지속 접근·외부 발송은 이번 범위에 없다. 로컬 공유 시연은 기존 인증된 actor/org/current source 권리로 보호된 저장 출력을 참조하고 취소 상태를 검증한다. 실제 bearer token이나 외부 접근 권한을 발급하지 않는다. 공유의 identity/event/권리/경로 포트는 아직 별도 확정 전이다.

PF-Q4 출력 화면 P01의 품질미확인·승인전은 유지한다. 승인/예산 양성은 별도 합성 정의·요건·경계 fixture를 사용한다. 실제 고객 연결은 CUSTOMER-01~05 보류다.
