# J08 자료 개정·새 평가 production 연결

기반 `88094b0c` 위에서 worker `ccb1c90b`(수신 `fbe9543d`)의 domain/application 파일을 보존하고 실제 SQL 저장소, 고정 근거 resolver, 같은 transaction UoW·등록 감사, TC Result3/Economic1 dispatcher, HTTP·네 Next route를 연결했다. [API 계약](../material-api-contract.md), [검증 명세](verification.json), [원본 bytes](native-manifest.json)를 함께 확인한다.

자료 명령은 typed 개정 ID/hash와 CAS 예상 head를 받는다. 서버가 실제 org/customer/service/기간과 native ledger/dataset/hash, 원문 capture·고정 rights·applicability 계보를 대사한다. 측정 원문은 source/hash/rights에 정확히 맞는 서비스 applicability가 있어야 한다. 신규 발견이 없거나 여러 개면 명시적으로 차단하며 과거 자료는 저장된 pin으로 복원하므로 나중 적용성 검토가 과거 manifest를 바꾸지 않는다. 직접 금액·providedFields·권리·승인·계산 결과를 받지 않는다. 분 단위 검토 노동만 reviewMinutes를 충족한다. 계약 자료는 계약의 고정 근거와 별도 정확한 서비스 적용성 연결을 요구한다.

같은 transaction에서 자료/head, 새 native engine row, material manifest, evaluation link, command receipt, 감사가 저장된다. UUID key 재생·stale head·권리 회수·감사 실패 전체 rollback 및 저장 뒤 fresh DB membership 검사를 실행했다. 저장된 TC·Economic1은 원래 typed 입력/hash와 다시 대사하며 조회는 현재 read 권리만 요구한다. process 회수·source 철회 뒤 read가 허용된 고정 결과는 유지되고 새 처리는 차단된다. read 회수 뒤 GET은 403으로 본문을 숨긴다. 초기 시연 수치는 `audit_only`이며 고객 입력으로 복사하지 않는다.

18개 owning 검증(15 factory/DB + 3 실제 Next entry)과 관련 169개 검증이 통과했다. Next entry 3개는 두 묶음에 겹친다. 관련 128개는 worker의 domain/application memory/mock 포트 시험이며 실제 DB 증거로 확대하지 않는다. 새 TC는 실제 Result3로 저장되고 typed 합성 비용·outcome은 새 Economic1으로 저장된다. 미확인 비용/ROI는 미확인으로 남고 승인·지급은 만들지 않는다. Formal migration 0046 포함 161개 테이블, 암호화 전체 backup/strict restore 및 자기일치 고정 rights pin 손상 거부를 확인했다. 실제 disk PGlite를 닫고 재개방한 뒤 process가 회수된 과거 Economic1을 그대로 읽고 새 명령/감사 증가 없이 재평가를 차단했다. [재개방 표본](native/durable-findings.json)은 customer mode의 합성 자료다.

webpack build/생성된 Next route validator TypeScript, 전체 typecheck, 변경 ESLint warning 0/Prettier, architecture, db:check와 기존 TC·billing parser 봉인 artifact 검사가 통과했다. 빌드가 자동 추가한 tsconfig include는 원본 bytes로 복원했다. 운영 DB·인증 연결·외부 호출은 하지 않았다.

RED 원본도 보존한다. 초기 adapter/fixture의 누락 근거·경계·과도한 scope spread를 교정했고, embedded pg_dump가 같은 연결에 남긴 read-only transaction의 SQL25001은 격리 backup 종료에서 정리했다. native trigger 보강 중 모호한 SQL alias42702도 실제 DB에서 재현·수정했다. 이전 초기 리뷰 TRUNCATE 시험은 신규 FK가 먼저 차단했으므로 CASCADE 시도에 기존 불변 trigger가 실제로 거부하는지 확인한다. 청구 backup 시험의 최신 전체 테이블 기대값은 0046 이후 161로 갱신했다. 어느 보호 조건도 비활성화하여 GREEN으로 만들지 않았다. 손상 시험은 별도 복제 합성 DB에서만 immutable update trigger를 잠깐 해제한 뒤 다시 활성화하여 전체 row/constraint snapshot이 자기일치하는 손상 archive를 만들고 실제 strict restore 거부를 검사한다.

검증된 경계는 로컬 합성 입력과 실제 DB/engine/Next Web Request·Response다. compiled Next TCP/브라우저의 자료 교체·재방문 여정, native PG 두 세션 경합, 계약/매출 resolver 전체 흐름, 최신 전체 gate와 원본 180 기준 판정은 후속 검증이다. CUSTOMER-01~05는 보류하며 기존 96 PASS / 0 FAIL / 84 PARTIAL을 자동 승격하지 않는다. 테스트 수를 기능 완료 수로 환산하지 않는다.
