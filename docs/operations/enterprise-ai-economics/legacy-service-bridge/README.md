# 실제 기존 계산 결과의 서비스 원장 연결

기준선 dfd5d442의 프로젝트 전용 producer에 별도 서비스 producer를 연결했다. 원래 projectLegacyPlanCostLines, legacy run/input/result, 현재/과거 TC 및 projection artifact는 수정하지 않았다. 기존 preview/save API의 optional serviceBindingRevisionIds(UUID[])를 받아 같은 조직·모드·시나리오 등록·업무·서비스 개정·기간·고정 비중을 대사한다. 금액은 서버가 실제 native 구성 행으로부터 계산한다. 기존 화면에도 이 typed 입력을 연결했다. 새 canonical browser는 UNRUN이다.

고정60/30/10 정책의 첫 서비스에는 원래 구성 비용의60%를 적용한다. 30%와 미배분10%는 원래 불변 정책에 보존한다. 같은 원천 행을 공유하는 업무들의 서비스 비중이 다르면 별도의 공통비 배분 근거가 필요하므로 VALIDATION_FAILED로 차단한다. 업무 수량을 임의로 더하거나 비용을0으로 채우지 않는다. 모두 declared assumption/synthetic planning이며 실제 청구·품질 관측·실현 절감이 아니다.

고정 매핑 revision/hash와 비중은 비용 행 payloadHash에 포함되는 엄격한 legacy-service-bindings/1 tag proof로 저장한다. application/strict repository/append0053 SQL이 같은 매핑·서비스·기간·구성 금액을 대사한다. 기존 project guard는 v1 함수로 보존했다. 새로운 비용 행·원장·TC 채택에서 current source state 및 read/process/internal_report를 검사한다. 자기가 hash를 다시 계산한 SQL 금액 위조도23514로 거부한다. 멱등 replay와 다른 inputHash 신규 TC가 현재 권리를 우회하지 않는다.

과거 strict 복원은 불변 proof만 대사한다. 사용자 조회는 현재 read, CSV는 read/internal_report를 확인한다. process 회수 뒤 신규 처리/replay422를 거부하면서 기존 TC를 보존한다. read 회수 뒤 문서는 null/restricted, full CSV403, 명시적 restricted CSV는 금액 없는 메타 정보를 반환한다. 플랫폼 감사와 기존 멱등 guard는 같은 transaction이다.

native/에 HTTP400 미지원 serviceBindingRevisionIds RED를 보존했다. 이후 실제0000~0053/memoryPGlite/HTTP·감사·멱등으로 기존5+신규5=10시험 PASS를 확인했고, 추가 split TC source manifest/hash/strict 복원1시험을 별도 실행해 PASS(10 skip)했다. 서로 다른11시험이지만 최종11개 전체를 한 명령으로 실행했다고 표현하지 않는다. process403 기대 오류는 기존 VALIDATION_BLOCKED422 계약에 맞춰 교정했으며 실패 로그도 보존했다. type/lint/arch/db169/no drift/static artifact 검증을 별도 기록했다. synthetic actor/auth/금액 자료이고 실제 고객 인증/livePG 독립 connection은 UNRUN이다.

T10/EE-CALC-02 서버 연결 범위의 증거이다. 전체180 PASS로 승격하지 않으며 canonical 사용자 흐름·매핑 상세 drawer·서로 다른 비중의 공통비 배분 정책·provider downstream consumer·전체 final gates는 별도 통합 판정이다. 기존55/180의 ID/개수는 바꾸지 않았다. 시험 개수를 기능 완료 개수로 환산하지 않는다.

기존3192 preview의 source/cache/process는 보존했다. 최종 guard는 기존6개+preview 및 canonical/provider/bridge native 보고 root 모두를 포함해4GiB/16GiB/320MiB를 확인했다. 삭제/다른 세션 프로세스 종료/운영 DB/외부 발송/배포는 하지 않았다.
