# 목록 일괄 조회 독립 검토

2026-10-15. 변경 전 보존 원문 네 개와 최종 제품 변경 여섯 개를 대조했습니다. 두 검토자는 제품 수정이나 별도 실행을 하지 않았습니다. 시험 통과와 성능 수치는 실제 실행 로그를 근거로 별도 기록합니다.

## 조회 구조

query_design_review는 원시 배치와 기존 decoder 경로, 현재 head, 잠금·snapshot 경계, 준비 배열 비용을 확인했습니다. 수정이 필요한 권한·무결성 우회는 찾지 못했습니다.

최초 검토에서 P2 한 건을 지적했습니다. SQL의 128개 chunk만으로는 공유 근거의 중복 참조 배열을 줄이지 못합니다. 수집 단계는 scope/source/rights/state 조합 Map으로, helper는 scope별 source/rights/state Set으로 바꿨습니다. 재검토에서 이 지적이 해소됐고 새 수정 필요 사항은 찾지 못했습니다.

이번 변경은 workloadResultBindings와 고정 공급망 평가의 등록 scenario에서 찾은 네 evidence 테이블의 국소 배치입니다. case/evaluation/service 전체 배치 완료로 보고하면 안 된다는 범위 제한을 반영했습니다. scenario ID는 evidence ID이므로 조직 범위의 evidence 행에서 실제 source ID를 읽어 준비합니다. 이 확장도 재검토했으며 추가 수정 필요 사항은 찾지 못했습니다.

## 권한·무결성

rights_integrity_review는 아래 조건이 유지되는지 읽기 검토했습니다.

- 원시 응답을 pending에 모으고 성공·active·같은 epoch 조건에서만 게시합니다.
- schema/hash는 기존 소비 지점에서 검사합니다. source·rights·state 관계와 현재 목적별 권리 판단은 계속 실행합니다.
- lock=true는 원시 배치를 사용하지 않습니다. 세션·잠금 SQL reset과 close는 배치도 비웁니다.
- null은 정상 부재이며 undefined는 미준비입니다. 기존 소비자의 null/오류 경로를 유지합니다.

중대한 수정 필요 사항은 찾지 못했습니다. 진행 중 reset 후 늦은 완료, 손상된 접근 불가 자료의 처리 순서, 네 테이블 각각의 부재 의미를 추가 반례로 권고했습니다.

## 실행 근거와 경계

확장한 후보의 13개 파일·75개 회귀가 통과했습니다. 새 단위 검사는 진행 중 reset, chunk, 중복·다른 scope의 응답, 정상 부재, close, 실패 재시도, 객체 복사와 일반 DB 비적용을 확인합니다. 실제 저장소는 배치 전후 source/rights/state/control 값, snapshot마다 재조회·재파싱, 미리 해석하지 않은 손상 payload의 소비 시 거부를 확인합니다.

기존 HTTP 회귀는 부분 권리·권리 회수·현재 담당자·정렬·집계·페이지·cursor/fingerprint와 관리 명령을 확인합니다. 이 중 모든 fixture가 네 테이블 배치를 사용하는 것은 아닙니다. 검토에서 이 연결 공백을 지적해 실제 binding이 있는 합성 홈의 통합 시험을 보강했습니다. 배치 source IN 조회를 snapshot 두 개에서 확인하고, prepare만 끈 개별 경로와 전체·limit1 응답을 비교합니다. 원천 상태를 새 access_restricted 개정으로 저장한 뒤에도 같은 마스킹·summary, fingerprint 변경·이전 cursor 409를 확인했습니다. 재검토에서 앞선 연결 공백이 해소됐다고 판정했습니다.

이 반례는 review-request의 현재 원천 상태 제한입니다. 권리 revision read=denied 변경이나 혼합 workSignal의 partial을 새 배치가 활성인 상태에서 직접 시험한 것은 아닙니다. 기존 HTTP 계약과 이 반례, 고정 합성 응답의 전후 대조를 함께 근거로 사용하며 대규모·운영 PostgreSQL 검증으로 확대하지 않습니다.

로그는 [최종 집중 회귀](../../../output/enterprise-home-batch-optimization-20261015/final-v2-regression.log), [타입](../../../output/enterprise-home-batch-optimization-20261015/final-v4-typecheck.log), [대상 lint](../../../output/enterprise-home-batch-optimization-20261015/final-v2-lint.log), [최종 시험 lint](../../../output/enterprise-home-batch-optimization-20261015/final-test-lint.log), [서식](../../../output/enterprise-home-batch-optimization-20261015/final-v2-format.log), [계층](../../../output/enterprise-home-batch-optimization-20261015/final-v2-architecture.log)입니다. 최초 대상 lint도 보존합니다. 새 시험 fixture에 빠진 의존성과 잘못 지정한 audit export는 타입 검사에서 발견해 수정했으며 실패 로그도 남겼습니다. 소스·측정·실패·종료 증거는 [실행 결과](README.md)와 연결합니다.
