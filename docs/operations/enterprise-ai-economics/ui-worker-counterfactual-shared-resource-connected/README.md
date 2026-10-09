# UI counterfactual·공유 배부 선택/저장 연결

소유 구현 커밋 `fde847ae738a7daeb0fa97749a1a79cd53a69044`의 16개 파일을 완료했다. 기존 UI를 유지하며 청구 mapping의 선택·복원·현재읽기·CAS 저장과 공유 자원 배부의 native 원장/새 TC 연결을 보완했다. 통합 기준은 `4702d2752352970eb35144749cf3c12b042d3b91`다.

- 청구: 선택이 기본 off이며 활성화하면 재현 실행과 7단계 ID만 저장 요청에 넣는다. v2 binding의 고정 선택을 복원하고 저장 직전 현재read를 다시 확인한다. 금액·문서·engine hash는 요청에서 생성하지 않는다.
- 공유 배부: 기존 비용 원장 편집에 배부 정책 고정 개정 ID를 추가했다. 저장 원장의 경계를 현재read로 가져오거나 호환 고정 경계를 명시해 미리보기 → 명시적 저장 확인 → 고정 GET → 새 TC 미리보기·고정·GET으로 이어진다. 원래 비용·업무별 배부·미배부와 unknown/capacity 제한은 서버 응답대로 표시한다.
- TC: 조직/모드·경계/원장 ID/hash·manifest와 저장 미리보기 지문을 대조한다. 현재읽기 실패나 restricted projection은 금액/미리보기/CSV 표시를 제거한다. 이전 고정 TC는 원장 ID와 함께 표시한다. CSV는 서버의 현재 지문 full 요청이며 durable 파일 재전송 증거로 확대하지 않는다.

소유 51파일·184시험 PASS. 마지막 공통 DTO fixture 키 보정 뒤 해당 controller 2시험을 다시 확인했고 최종 전체 typecheck도 PASS다. 이 2건은 184건에 포함된다. 변경파일 lint·전체 arch·format PASS이며 최종 보정한2개 fixture 파일의 lint/format도 PASS다. `verification-results.json`에 명령과 보정 전/후의 구분을 남겼다. RED·중간 타입/format 실패·최종 GREEN 원문은 [evidence](evidence)에 SHA256과 byte equality로 보존했다. 원문98파일 총502,331바이트다.

실제 브라우저 2여정은 **UNRUN**이다. 상위 안내로 통합 coverage 종료를 알았지만, 이 체크아웃에는 4702의 공유 native leaf/Next 등록과 최신 청구 projection·UoW·formal 0048/0049 runtime이 아직 모두 수신되지 않았다. [runtime 비교 후보](evidence/runtime-differing-reference-files.json)는 원본을 읽어 작성한 목록이며 최소/완전 의존성 closure를 주장하지 않는다. 통합 담당의 승인된 runtime 수신 및 중복 실행 없는 우선순위 조율 뒤 actuals/resources를 진행한다. API요청을 가짜 성공으로 대체해 브라우저 PASS를 만들지 않았다.

기존 캐시와 메모리 PGlite, 추가 캐시 256MiB + 증거 64MiB의 320MiB 제안을 유지한다. guard 현재 논리 저장량은2,431,385,587바이트이며 4GiB와 16GiB free 조건의 읽기 전용 사전 확인이 PASS다. 이 수치는 실제 여정 증가량의 최소 보장이 아니다. build 1GiB는 별도이며 이번에는 build·새 DB·서버·브라우저를 시작하지 않았다. 삭제나 guard 변경도 하지 않았다.

통합 수신 전용 `f688425584a20d7a2787b808c3db9748e6aeb7d9`는 parent가 다시 cherry-pick하지 않는다. 승인된8blob의 hash가 그대로이며 공통 코드 수동 변경·SQL/journal/조립 변경은 없다. 제품 통합은 소유 구현 커밋만 전달한다. 기존 `0271fd9793b7294ae30763028a62c7aff584dfda`와 J07/J08 증거·기준표·11화면 기록은 변경하지 않았다. 이 보고는 추가 UI 연결·단위검증 범위이며 backend 전체·고객 인수를 완료로 확대하지 않는다.

사용자가 요청한 root·TC CSV/portfolio-state의 Orchestrator 확인은 [계약 인수 요청](evidence/orchestrator-contract-request.json)에 보존했다. Git 이력상 root·TC CSV 수리는 `8c3207b13492adb32d85e9c05cdec57c45f3a5e5`, portfolio-state GET은 `ddbd48ddd41d9ed704928b517e9b42772d67308a`다. 최신 4702의 typed 경로·GET 반환과 현재 checkout의 byte 차이도 기록했다. 이 worker에는 다른 thread 송신 tool이 없어 parent 자동 인수 자료로 전달한다. 통합 담당의 최종 기준과 runtime 실행 확인이 남는다.

고객 연결·새 credentials·실모델 호출·외부 발송·운영 DB·main push·merge·배포는 수행하지 않았다. [수용 근거](acceptance-evidence.csv)는 PASS와 UNRUN, mock unit과 actual 파일·tool 증거를 구분한다.
