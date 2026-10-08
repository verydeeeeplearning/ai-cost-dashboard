# 로컬 합성 원문 보존 정책과 만료

보존 정책의 불변 개정·CAS head와 원문 만료 event를 정식0042에 연결했다. native blob의 hash·byteLength·capture는 유지하고 실제 bytes만 null로 제거한다. 공개 catalog/고객 원문은 명령 대상이 아니다. demo라도 비합성 근거가 연결된 blob은 SQL에서 차단한다. writer는 ENTERPRISE_EVIDENCE_RETENTION_WRITES_ENABLED=true를 명시해야 하며 기본값 false다.

같은 blob의 모든 capture에 만료된 현재 정책이 있고 hold가 없어야 만료한다. 정책/신규 capture가 blob 행 버전을 갱신하므로 오래된 repeatable-read snapshot은 원자 rollback해야 한다. 만료 event manifest는 capture/policy ID·hash를 모두 고정한다. 임의 null·삭제·부활은 SQL 및 strict reader에서 거부하며 재수집은 새 blob을 만든다. deferred presence 제약은 정상 backup 복원 순서를 허용하면서 등록 event 없는 원문 부재를 commit하지 않는다.

새3파일13PASS(backend8/실제 Next entry4/disk PGlite TC교차1)와 기존6파일38PASS, 합계9파일51PASS다. 원문 bytes 없는 정상 암호화 backup 복원, 정책·event hash를 함께 다시 계산한 미등록 필드 손상 거부, 현재 source read 회수, 조직·mode 격리, 공유 hold·미만료, 최초 정책/CAS/같은 key 재전송, 등록 감사 실패의 같은 transaction rollback을 검증했다. actual 저장 TC의 원장/Result3/고정 binding JSONB text·inputHash/resultHash/fingerprint와 strict 복원 값은 만료 전후 같았다. 타입·20TS scoped ESLint warning0·Prettier·architecture1640modules8440deps·db:check152tables·TC/계획 기존artifact PASS다.

초기 support 상대 경로 오류, generated FK의 선행 unique index 순서 오류, 기존 immutable P0001/VALIDATION_BLOCKED422에 대한 잘못된 시험 기대값을 별도 원본 로그로 보존했다. 최초 RED는 제품 동작 증거로 계산하지 않는다. [native manifest](artifact-manifest.json), [source manifest](source-manifest.json), [API 계약](api-contract.md)을 따른다. preexisting output/과 기존0000~0041 SQL·과거 snapshot·고정engine/golden은 변경하지 않았다.

실제 Web Request/Response의 Next export와 production composition/UoW이며 시험 DB resolver·합성 actor와 clock을 주입했다. live Next compiler/TCP·실제 Clerk·native PostgreSQL 두 세션 경합·브라우저 보존 UI는 미실행이다. 고객·운영 DB에 만료 명령을 실행하지 않았다. parser/mapping 변환 사슬, 전체 EE-DATA-11/12,55/180/latestwhole은 별도 후속이며 공식96PASS/0FAIL/84PARTIAL 유지다.
