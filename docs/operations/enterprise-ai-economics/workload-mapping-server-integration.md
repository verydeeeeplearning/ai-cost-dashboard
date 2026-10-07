# 매핑 서버 조립과 독립 저장 검증

2026-10-07 Windows 로컬 통합. common38bc120, 최종 leaf636128d→0253a0b, independent production follow-up b7e90d0→a748514를 반영했다.

enterpriseWorkloadMappingDependencies는 실제 DrizzleWorkloadMappingUnitOfWork와 같은 tx의 감사/멱등을 제공하고 application recordWorkloadMappingAudit 하나를 재사용한다. writer capability와 ENTERPRISE_WORKLOAD_MAPPING_WRITES_ENABLED는 기본false이다. 서버 인증/DB 설정이 없으면 PLATFORM_NOT_CONFIGURED로 응답한다.

## API

/api/organizations/{organizationId}/enterprise 아래 project-workloads POST, project-workloads/{projectWorkloadId} GET(dataMode/scenarioRevisionId), projects/{projectId}/scenario-revisions/{scenarioRevisionId}/workload-source GET(dataMode), project-workloads/{projectWorkloadId}/workload-bindings GET(dataMode/scenarioRevisionId)을 연결했다. workload-bindings와 workload-split-policies는 각각 POST 생성/GET {recordId}/POST {recordId}/revisions를 연결했다. 총10Next wrapper이며 고정 개정 GET은 revisionId를 선택할 수 있다. 모든 GET은 private no-store이고 중복query는 거부한다. generation/expectedRevisionId/멱등은 typed factory 계약을 사용한다.

binding View는 splitPolicy:{entityId,revisionId}|null을 제공한다. UI 재방문은 안정 정책 identity와 고정 revision을 정확히 선택할 수 있고 임의 최신 정책을 섞지 않는다. 등록 수량은 명시 가정·합성 의존이며 원래 legacy 시나리오 JSON/계산/승인 예산을 변경하지 않는다.

## 증거와 남은 범위

강화0034 적용 HTTP21/common3/parser3 =3파일27시험 PASS(15:01:09 UTC,47.06초), 전체typecheck,10Next+composition 변경ESLint warning0/Prettier, arch1458modules7255deps PASS이다. 독립 담당의 production UoW 13파일68시험·정식135public tables/journal SHA/snapshot목록·복합headFK·정책/binding/3audit 암호화복원·자기일치 등록/policy 손상거부 증거는 [독립 보고서](workload-mapping/workload-mapping-production-cross-check.md)에 보존했다. fixture는 productionUoW를 사용하고0034가 없으면 실패하며 번호 없는DDL로 대신 통과시키지 않는다.

각 handler의 실제 PGlite 저장/현재DB역할과이용권/멱등/등록감사는 합성fixture로 검증했다. Next thin wrapper는 type/계층 검사로 연결했고 운영Clerk 인증/실고객·PG두session 경합/11화면 전체고객연결은 확인하지 않았다. S02/S03 실제브라우저 연결과 전체180제품 판정은 후속이다.
