# 반사실·공유자원 최신 계약 UI 검토 인계

최신 통합 `4702d2752352970eb35144749cf3c12b042d3b91`를 읽기 검토했습니다. counterfactual `d9e8c8032286e2d8e3579dd3b32cca40a20be509`, shared resource native `54cad714287db812774da64bfa9f509b4b6985db`의 API·typed 계약을 기준으로 했으며 통합 coverage의 기준 HEAD를 바꾸지 않았습니다. 브라우저·빌드·새 디스크 DB는 실행하지 않았습니다.

기존 자원 UI는 자원·같은 기간 업무 선택·배부 저장·개정 읽기·변경 영향 미리보기가 이미 연결돼 있습니다. 신규 shared-resource-ledgers preview/save/read→고정 TC 연결은 없습니다. 기존 청구 UI는 반사실 실행 선택을 저장하지 않으며 차이 설명 status만 표시했습니다.

독립적으로 보완한 소유 코드는 다음 두 커밋입니다.

- `24f9afb94a576d20618d7708c918a496fdfd678a`: 6파일. 기본 비선택 반사실 7단계 입력 폼·문법 검증과 공유 원천/배부/미배분 상세를 준비했습니다. 같은 단계의 중복 비용행·잘못된 ID·미선택 단계 뒤 실행을 거부합니다. 입력을 끄고 켜도 사용자의 초안을 보존합니다. 공유 미산정은 확인 부분을 유지하며 0원·절감·SLO 충족으로 바꾸지 않습니다.
- `6c2f78b22d22968504154a8c6d03b03b934de5db`: 3파일. 기존 typed variance 계약으로 청구 화면에 고정 7단계 기여·계획 재현 조정·확인 기여·원인 미배정 잔차를 연결했습니다. 서버의 20−12+5.4+1.6=15 표시를 확인했으며 화면에서 기여나 원인을 계산하지 않습니다. unknown projection으로 바뀌면 이전 기여 상세를 제거합니다.

신규4파일/11시험과 직접 관련2파일/5회귀, 총6파일/16시험 PASS입니다. `tsc --noEmit --incremental false`, 소유9파일 lint·format, lint:arch PASS입니다. 단일 unit worker를 사용했습니다. [정확한 명령과 판정](verification-results.json), [원본 증거와 해시](evidence-manifest.json)를 보존했습니다. RED는 missing-implementation suite 초기화 실패이며 assertion 실행 실패로 확대하지 않습니다. 이번 증거는 jsdom/fixture 단위 결과이고 신규 actual HTTP/browser 저장의 증거가 아닙니다.

**선택·저장 연결은 미완료입니다.** 반사실 폼은 아직 mapping write에 붙이지 않았고 공유 상세는 아직 신규 native API에 붙이지 않았습니다. 계약을 직접 import하기 위한 common8 exact blob 수신 확인이 필요합니다. 위임의 공통 파일 소유권에 따라 복사·수동 수정하지 않았으며 확인 질문을 제출했습니다. [정확한 파일8개·기준 hash](verification-results.json)의 pendingRequiredContractReceive를 확인해 주세요. 새로운 제품 DTO를 복제하지 않습니다. 이8개 typed 파일 수신만으로 native 서버 조립·SQL까지 검증된 것으로 기록하지 않습니다.

수신 뒤에는 기존 `ServerBillingScopePanel`에 optional counterfactual 선택/고정 실행 현재 read 재조회/기존 mapping CAS 저장/고정 binding 복원을 연결합니다. `ServerInvestmentWorkflowsPanel`의 현재 배부 개정 선택 다음에 typed native preview→명시적 고정→exact read→새 TC를 연결합니다. 통합의 동일 handler/UoW/공식0048·0049 SQL 기준이 브라우저 fixture에 있어야 합니다. 공통 조립·번호 SQL의 수신과 최종 실행은 부모가 조율합니다.

연결 후 제안하는 최소 브라우저 경로는 actuals의 반사실 선택1개와 resources의 공유 원장/새TC 선택1개입니다. 현재read/process, 취소·반복 클릭·재방문·정정 후 과거 고정 불변, 390px/뒤로가기를 두 여정 안에서 확인합니다. 실제 고객 연결·실인증·물리 DB 재오픈 증거로 확대하지 않습니다. [경로·예약 인계](browser-reservation-handoff.json)에 범위가 있습니다.

기존 전용 Next cache와 memory fixture를 재사용할 경우 초기 예약안은 cache 추가256MiB+별도 증거64MiB, 총320MiB입니다. 누적 가드2448075766B+cache268435456B는4GiB 이내의 산술 검사 PASS입니다. 실제 실행 증가량의 확인된 최소값은 아니며 새 실행은 상위 우선권 반환 뒤에 시작합니다. 별도 제품 build 예약안1GiB와 구분합니다. 자료 삭제·가드 해제 없이 C 여유16GiB와 누적4GiB 가드를 유지합니다.

이전 native 증거 보고 `d2f9614e7330efa7baa068c3cf91dbb11a66494d`, common 후속 `6daff1ca7ee51bd87df595550ea9d98648e17518`와 원32기준/10여정의 문구·FAIL/UNRUN은 변경하지 않았습니다. 앞선 브라우저·152시험 PASS를 이번 신기능 실제 저장 PASS로 확대하지 않습니다. 전용3192는 종료 상태입니다. 다른 worktree와 통합 공식 진행 기록을 수정하지 않았습니다.
