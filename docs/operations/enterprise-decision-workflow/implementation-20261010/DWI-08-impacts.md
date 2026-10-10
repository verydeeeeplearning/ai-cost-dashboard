# DWI-08 저장 원천의 영향 조회

2026-10-11에 저장 비용 행의 원천 참조에서 원장·TCA·안건 평가로 이어지는 읽기 전용 SQL·HTTP 경로를 연결했습니다. 원천 정정 사슬은 기존 DWI-08 조회를 사용합니다. DWI-08 전체의 자동 신호·재검토 업무 생성은 아직 완료하지 않았습니다.

`GET /api/organizations/:organizationId/enterprise/facts/impacts`는 `dataMode`, `sourceId`, `sourceRecordKey`, `sourceRevision`을 받습니다. 중복 query와 알 수 없는 필드를 거부하고 `private, no-store`로 반환합니다. HTTP는 현재 조직·자료군 권한을 확인한 뒤 같은 조직·mode·source의 사슬을 읽습니다. source 키·개정·hash가 일치하는 저장 참조만 연결하며 현재 원천으로 과거 고정 금액을 바꾸지 않습니다.

비용 행 v3의 `sourceDecisionFact.fact`, `dependencies`, `history`를 역조회합니다. 실제 `tca_ledger_lines` membership과 `tca_evaluations`, `enterprise_decision_evaluation_tca_inputs`를 따라 고정 안건 평가를 찾습니다. 참조 중복은 SQL에서 제거합니다. 같은 평가가 여러 고정 원장에 연결되면 각각의 관계를 반환합니다. 현재 안건 개정 여부와 보관 상태를 별도 필드로 표시합니다. 과거 평가와 보관 안건을 현재 재검토 대상으로 자동 등록하지 않습니다.

응답의 `coverage.kind=stored_cost_line_pins`, `complete=false`는 조회 범위가 저장 비용 행의 고정 참조라는 뜻입니다. 저장되지 않은 입력, 공개 참조 개정, 전체 입력 manifest의 제외된 원천까지 완전한 영향으로 표시하지 않습니다. 응답의 `persisted=false`는 조회가 사실·원장·평가·감사·신호를 쓰지 않는다는 뜻입니다.

고정 원장과 TCA는 기존 엄격한 reader로 검증하고, 원장의 고정 원천·근거·지원료·공유 자원·계획 등의 현재 읽기 권한을 확인합니다. 안건 평가는 기존 `EnterpriseDecisions.readWorkflowEvaluation`를 호출해 대상·근거·실행 참조의 현재 권한 검사를 재사용합니다. 반환 직전에 새 snapshot으로 원천·원장 권한을 다시 확인합니다. reader가 주입되지 않은 상태에서 안건 관계가 발견되면 성공 응답을 반환하지 않습니다.

원천 사슬은 기존 256개 한도를 유지합니다. 영향 관계는 SQL에서 최대 257개 행까지 취득하고 256개 초과 시 `PAYLOAD_TOO_LARGE`로 거부합니다. 일부 관계를 완전한 영향으로 반환하지 않습니다. 원천 권한은 이 조회보다 먼저 확인합니다. 새 migration·저장 표·알림·업무 쓰기는 추가하지 않았습니다. JSON 역조회는 현행 저장 참조를 사용하며 대규모 자료의 성능 SLA를 확인한 결과는 아닙니다.

검증은 실제 격리 PGlite와 HTTP factory로 청구 정정·과거 원천·사용량 근거·정정 이력→원장→TCA→안건, 고정 hash·감사 불변, 조직·mode 격리, 현재 권한 회수·반환 직전 회수, 중복 제거, 257개 실제 영향 행의 거부를 확인합니다. 현재 안건 개정·보관 상태와 기존 workflow reader의 권한 거부 전달도 확인합니다. 실행 명령·로그·파일 hash는 [검증 기록](DWI-08-impacts/result.json)을 따릅니다.

실제 안건에만 있는 다른 근거의 권한 회수 fixture, 브라우저·실제 PostgreSQL 경합·대규모 성능·전체 빌드·운영 반영은 검증하지 않았습니다. 그 안건 권한 경계는 기존 reader 위임과 거부 전달 시험으로 확인했습니다. 기존 workflow 엔진의 한 서비스 대상 제약은 유지합니다. 운영 DB·실고객·환경 변수·시연 서버·배포·push는 변경하지 않았습니다.
