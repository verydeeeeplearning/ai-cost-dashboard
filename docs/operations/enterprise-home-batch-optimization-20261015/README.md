# Enterprise 홈 목록 일괄 조회 최적화 결과

2026-10-15. 목록 일괄 조회의 국소 구현·기능 회귀·전후 비교를 마쳤습니다. **SQL 감소는 확인했지만 홈 지연의 일관된 개선은 확인하지 못했습니다.** [실행 계획](../../plans/PLAN_enterprise-home-batch-optimization.md)과 [원본 설계](../../design/DESIGN_enterprise-home-performance.md)를 따릅니다. 실제 폴더는 `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration`입니다.

## 구현

전체 작업 목록에서 등록 결과와 고정 공급망 평가의 등록 scenario가 가리키는 원천을 모읍니다. scenario ID는 evidence 개정 ID이므로 조직 범위의 evidence 행에서 실제 source ID로 바꿉니다. 참조를 중복 제거하고 128개씩 나누어 source·control·rights·state 네 테이블을 일괄 조회합니다.

원시 결과와 정상 부재만 같은 RO snapshot에 보관합니다. schema·hash는 기존 소비 시점에 검사하며, 같은 실제 행의 순수 검증만 재사용합니다. 현재 head와 목적별 사용권·retention·멤버십 판단, 원천별 isolated 실행과 관계 검증은 계속 수행합니다. 세션 SQL·reset·close는 배치를 비우며 잠금·쓰기·일반 DB는 준비 결과를 사용하지 않습니다.

기존 순서대로 전체 목록을 투영한 뒤 정렬·집계·fingerprint·필터·페이지를 계산합니다. 두 snapshot과 페이지 밖 변경 감지를 유지합니다. 애플리케이션은 선택적 prepareListReferences 포트 하나를 호출하며 SQL과 raw 저장은 infrastructure에 둡니다.

이번 범위는 두 참조 경로에 연결된 네 evidence 테이블입니다. 모든 case/evaluation/service와 원천 신호 그래프를 일괄 로딩한 구현은 아닙니다. 기존 개별 조회도 준비되지 않은 참조에 그대로 적용합니다.

## 기능 검증

최종 제품 소스의 13개 파일·75개 회귀가 통과했습니다. 새 통합 시험의 의존성 타입을 보완한 뒤 해당 시험도 다시 통과했습니다. 전체 타입, 변경 대상 ESLint·Prettier, 계층 검사에서 오류가 없었습니다. [독립 검토](code-review.md)에서 지적한 중복 배열 비용과 배치 활성 권한 반례의 공백을 보완했습니다.

| 확인 항목 | 실제 확인 범위 |
| --- | --- |
| 배치 경계 | 128개 chunk, 중복 제거, 조직·모드·공개 scope 구분, 정상 부재와 미준비 구분입니다. |
| 실패·수명 | 중복·다른 scope·추가 응답 거부, 실패 재시도, reset 중 늦은 완료 폐기, close 거부, 객체 복사입니다. |
| 저장소 | 배치 전후 source/rights/state/control 값과 snapshot별 재조회·재검증이 같습니다. 손상된 payload는 준비 시 해석하지 않고 실제 소비 때 거부합니다. |
| 배치 활성 홈 | 실제 workload binding의 source IN 조회를 두 snapshot에서 확인했습니다. prepare만 끈 개별 경로와 정상·접근 제한 뒤의 전체/limit1 JSON이 같습니다. |
| 현재 원천 제한 | 새 access_restricted 상태 개정 뒤에도 집계는 같고 마스킹·링크 제거·fingerprint 변경·이전 cursor 409가 유지됩니다. 권리 revision의 read=denied 변경을 직접 시험한 반례는 아닙니다. |
| 기존 HTTP 계약 | 부분 권리, 탈퇴 담당자, 관리 CAS·재전송, 집계·정렬·페이지·cursor/fingerprint, 고정 평가·홈의 회귀입니다. 기존 fixture 모두가 새 배치를 사용하는 것은 아닙니다. |
| 실제 브라우저 | 기존 3201 서버를 유지했습니다. 새로고침 전후 8회씩 모두200·작업3건이며, all/mine/unassigned/overdue도 각각3/3/0/0과 같은 집계를 표시했습니다. |

## 성능 측정 경계

합성 작업 세 개·고정 시각/ID·동시1·warm-up 제외100회·33/33/34 block입니다. Node v22.20.0, Next16.3.8·Drizzle0.45.3·PGlite0.5.8 설치 환경에서 실제 홈 route factory와 저장소, 격리 메모리 PGlite를 연결했습니다. 이 격리 측정은 Next 서버나 Clerk를 통과하지 않습니다. 다섯 filter/limit 조합의 전체 JSON, parser·현재 접근 검사, GET 무쓰기·저장 개수·DB close도 대조합니다. SQL 수는 Drizzle logger callback이며 직접 BEGIN/COMMIT은 포함하지 않습니다.

현재 3201의 브라우저는 별도 측정입니다. Next 개발 서버·합성 Clerk/session·같은 메모리 자료에서 버튼 클릭부터 다시 활성화될 때까지 측정합니다. 소표본과 실제 시각 진행이 있으므로 전체 JSON 동등성·SQL 수는 격리 측정으로 확인하고, 브라우저 수치를 운영 p95로 해석하지 않습니다.

첫 후보의 조회는220→206회였지만 등록 scenario의 원천 세 개가 빠져 있었습니다. 해당 실행100회·느려진 지연도 보존하고 힌트 경로를 보강했습니다. 변경 전 코드의 재측정과 최종 후보 결과를 함께 판단합니다.

최종 후보의 SQL callback은186회(SELECT184회+설정2회)입니다. 네 source 계열은 개별 조회48회에서 batch8회로 줄고 참조 힌트6회가 추가돼, 전체220→186회로34회(15.45%) 감소했습니다. source 배치 한 번의 ID는6개이며 이 네 계열의 개별 조회는 남지 않았습니다. parser6회·현재 접근 검사144회는 유지됩니다.

| 실행 순서 | SQL callback | API p50 | API p95 | 100회 CPU | 프로세스 최고 RSS |
| --- | ---: | ---: | ---: | ---: | ---: |
| 변경 전 A | 220 | 540.90ms | 792.59ms | 59.640초 | 1,041.60MiB |
| 첫 후보 | 206 | 566.31ms | 874.81ms | 61.063초 | 1,066.16MiB |
| 최종 후보 | 186 | 477.52ms | 768.17ms | 54.078초 | 1,053.79MiB |
| 변경 전 B 재측정 | 220 | 478.76ms | 611.63ms | 50.391초 | 1,057.78MiB |

네 실행의 총400회가 성공했고 오류·timeout·취소는0입니다. 전체 JSON과 다섯 조합 응답은 같으며 금지쓰기0·저장 개수 불변, 실행마다 DB close1회·종료 오류0을 확인했습니다. 실제 로드 원문 해시를 비교해 baseline은 보존한 네 원문, 후보는 변경 네 모듈과 신규 helper를 사용했는지 확인했습니다. 그 밖에 로드한 TypeScript 소스는 같았습니다.

최종 후보는 첫 기준선보다 짧지만 반복 기준선 B와 p50은 거의 같습니다. p95는 B보다25.59% 길고 CPU도7.32% 높습니다. B 자체가 A보다 빨라 시간 순서·warm 상태의 변동이 큽니다. 첫 기준선만 골라 속도 개선율을 확정하지 않습니다. 최고 RSS는 seed를 포함하며100ms interval은 WASM 구간을 놓칠 수 있어 프로세스 고수위를 사용했습니다. A 이후 보완한 요청 경계 표본과 초기 진단1회는 최종 후보·B에 동일하게 적용했습니다.

최종 브라우저 중앙값은 변경 전1,292.5ms와 변경 후1,295.5ms입니다. 이 소표본에서는 속도 개선을 확인하지 못했습니다. 첫 후보의1,037.5ms를 최종 후보의 성능으로 사용하지 않습니다.

## 증거와 남은 범위

고유 증거는 [실행 출력](../../../output/enterprise-home-batch-optimization-20261015/)입니다. before-source manifest와 실제 로드 원문 해시, 벤치마크 코드·JSON·전체 응답·비교, [브라우저 최종 대조](../../../output/enterprise-home-batch-optimization-20261015/browser-final-comparison-proof.json), [필터](../../../output/enterprise-home-batch-optimization-20261015/browser-final-filters.json), [75개 회귀](../../../output/enterprise-home-batch-optimization-20261015/final-v2-regression.log), [배치 활성 제한 재검증](../../../output/enterprise-home-batch-optimization-20261015/active-batch-rights-final.log)을 보존합니다.

최종 후보 실행은 `0ac0555a-e9fd-488c-ad8b-55eb99d87c86`, 기준선 B는 `ecfb4293-cab2-4e38-9e29-aece00374d03`입니다. [측정 방법·최종 대조](../../../output/enterprise-home-batch-optimization-20261015/measurement-notes.md), [제품·시험 manifest](../../../output/enterprise-home-batch-optimization-20261015/implementation-manifest.json), [코드 검토](code-review.md)로 실행과 변경 범위를 연결합니다.

[최종 비교 JSON](../../../output/enterprise-home-batch-optimization-20261015/benchmark-comparison-7540beeb-95f2-44c4-b5df-fef352eaac05.json)에는 네 실행의 수치·소스 해시·SQL 차이와 검증 결과를 함께 기록했습니다. 초기 실패와 중간 후보도 같은 폴더에 보존했습니다. 모든 측정 프로세스는 종료됐으며 기존 3201 서버는 계속 유지합니다.

첫 benchmark의 JSON import 구성 실패, RO 연결 전 RED, 새 fixture 의존성과 audit export의 타입 실패도 보존했습니다. 수정 전 실패를 없애거나 성공 실행 수에 포함하지 않았습니다.

25/50/500건 부하·동시20·운영 PostgreSQL·생산 Next/Clerk·전체 coverage/E2E/build·전체 공통 품질 게이트는 이번 검증이 아닙니다. 기존 전체 품질 실패·미검증과 DWI-45 성능 목표를 완료로 바꾸지 않습니다. SQL이 줄어든 결과와 사용자 대기 개선은 구분합니다.

남은 case/evaluation/service 복원·참조 검증의 CPU 비용과 개발 서버/인증 대기를 분리해 다음 병목을 확인해야 합니다. 이번 계측은 다음 변경의 우선순위를 판단하는 근거이며 운영 속도 개선의 수용 판정은 아닙니다.

120GB 저장 상한·최소 여유16GiB와 기존 자료를 유지했습니다. 제품 DB schema·실제 고객 연결·운영 반영·push·배포를 변경하지 않았습니다. 기존 미커밋 변경을 포함해 일괄 commit/reset하지 않았습니다.
