# 12개 대표 업무 조작 검증

로컬 관리자 인증 대역, 실제 Next·API·디스크 DB에서 수행한 결과입니다. [82개 독립 대사](journey-numbers-e59f2324-3855-4c79-a800-85a91440c6bf.json)와 각 여정의 요청·응답·저장 ID·재방문 근거를 함께 봅니다. 실제 고객 권한·Clerk·운영 PG와 개별 사례의 모든 명령은 별도 범위입니다.

| 여정 | 실제 확인한 결과 | 저장·재방문 근거 |
|---|---|---|
| CJ-01 모델·입력 | A01의 3,000건 비교와 A03 입력 40,000토큰 비교를 저장했습니다. A03은 120/675 USD이며 같은 키 재전송에서 업무 행이 늘지 않았습니다. | [A01 복원](CJ01-A01-restored.json), [A03 저장·재전송](CJ01-A03-saved-replay.json) |
| CJ-02 공수·재시도 | 채택률 0.6에서 순공수 -4,800분, 0.648에서 0분을 확인했습니다. 재시도율 0.25에서 호출 25,000·입력 75M·출력 12.5M으로 저장·복원했습니다. | [실제 입력·정상 응답·복원](CJ02-operating-stage.json) |
| CJ-03 전체 비용 | C01의 부분합을 보완해 500,000원을 고정했습니다. C06은 미확인 상태를 거쳐 보안·교육을 보완한 800,000원을 별도 고정했습니다. | [C01 고정](CJ03-frozen.json), [C06 보완](CJ03-C06-completed.json), [재시작 복원](CJ03-C06-origin-restored.json) |
| CJ-04 배부 | D01 500,000/300,000·미배분 200,000, D02 300,000/200,000/500,000, D03 51/25/25, D06 400,000/600,000원을 저장·복원했습니다. | [네 사례의 요청·개정·결과](CJ04-allocation-stage.json) |
| CJ-05 계약 전환 | 같은 고정 계약에서 10·11·12월의 실제 순수 미리보기를 확인했습니다. 11월 결과 뒤 10월의 실제 응답을 늦게 전달해도 현재 입력·결과가 유지됐습니다. | [전환일 비교](CJ05-E04-timing.json), [늦은 실제 응답](CJ05-late-native-response.json) |
| CJ-06 투자 조합 | F01의 현금·공수 한도를 보완했고 F04의 S 의존을 포함해 현금 1,100만원·공수 9,000분을 고정했습니다. F05의 상호 배제 위반은 422로 거부한 뒤 정상 조합으로 복구했습니다. | [F01](CJ06-portfolio-stage.json), [F04](CJ06-F04-recovered.json), [F05 거부](CJ06-F05-exclusive-rejected.json), [복구](CJ06-F05-recovered.json) |
| CJ-07 실적 정정 | G01 중복 입력을 거부한 뒤 원가를 정정했습니다. G03은 105만원·계획 대비 5만원 차이의 새 비교를 저장했습니다. G06의 청구·사용 추정 혼합 파일은 거부됐습니다. | [G01](CJ07-corrected-comparison.json), [G03](CJ07-G03-corrected.json), [G06](CJ07-G06-mixed-rejected.json), [기본 주소 복원](browser-final09-overlay.json) |
| CJ-08 품질·분모 | H01 두 탭 충돌 409 후 현재 값 조회·재저장을 확인했습니다. H02 공동 960, H03 원시 시도 1,250/고유 950, H05 부분 표본 제한을 저장·복원했습니다. | [CAS 복구](CJ08-CAS-recovered.json), [H02](CJ08-H02-confirmed.json), [H03](CJ08-H03-confirmed.json), [H05](CJ08-H05-sample-limited.json), [최종 표시](browser-final10-H-aaa288c0-32f1-4bfc-82ee-25c8d6294229.json) |
| CJ-09 상품·매출 | I01 예상 295,000/범위 이익 95,000, I02 구간 단가 변경 후 160,000/10,000, I05 단위 대응 변경을 확인했습니다. I06 환불 20,000·인식 240,000을 같은 dataset의 새 개정으로 저장했습니다. | [I01](CJ09-product-I01.json), [I02](CJ09-I02-tiers.json), [I05](CJ09-I05-converted.json), [I06](CJ09-I06-confirmed.json), [재시작 후 최신 행](restart-ui-head-green.json) |
| CJ-10 검토·선택 | J01 초안 보완→고정→검토 제출·완료→선택을 수행했습니다. J02의 기존 고정 선택도 재조회했고, J01 기본 주소에서 현재 선택의 고정 평가가 복원됐습니다. | [입력](CJ10-input-revision.json), [고정](CJ10-frozen.json), [검토](CJ10-reviewed.json), [선택·멱등](CJ10-selected-idempotent.json), [J02](CJ10-J02-restored-ready.json), [기본 주소](browser-final09-overlay.json) |
| CJ-11 한도·계획 | 한도 85,000 USD, 예약·연결 72,836.064, 잔여 12,163.936/지급 0을 확인했습니다. 활성 연결 거부→명시 해제→같은 승인 입력의 새 키 재시도도 검증했습니다. J04 새 계획과 기존 계획은 실행 예정으로 남습니다. | [예산 연결](CJ11-J03-linked.json), [복원](CJ11-J03-restored.json), [거부](CJ11-retry-active-rejected.json), [해제 후 복구](CJ11-retry-after-release.json), [실행 계획](CJ11-J04-created-restored.json) |
| CJ-12 재검토·권리 | J05는 9월 비용 816,000원을 근거로 8월 고정 평가의 새 검토를 완료했습니다. J06의 옛 원문 403을 유지하고 적법 자료의 새 평가·검토·선택을 저장했습니다. | [다음 기간 근거](CJ12-J05-next-period-source.json), [검토](CJ12-J05-followup-reviewed.json), [복원](CJ12-J05-restored.json), [적법 평가](CJ12-J06-lawful-evaluation.json), [검토·선택](CJ12-J06-reviewed-selected.json), [복원](CJ12-J06-restored.json) |

계약 전환은 저장된 고정 계약을 읽는 미리보기입니다. 검토 완료·선택은 투자 승인·예산 연결·계약 체결·지급과 구분합니다. 품질·전체 TCA·실제 관측·성과가 미확인인 항목은 비용·입력 보완만으로 확인 상태가 되지 않습니다.

추가 경계 검사에서는 [실제 응답 유실과 늦은 응답](edge-journeys-e275a8d2-adf0-4cbc-b524-48687486c410.json), [60개 편집 진입](editor-entries-abb55d53-b6e8-4566-8d88-d92b9b470884.json), [역할 거부·정상 저장](role-ui-9a3f40f2-7f5a-4814-9171-a69e4e545810.json), [G04 누락 원가 보완과 새 브라우저 복원](missing-cost-ui-b8113893-b70b-414c-9a10-e718dd355528.json)도 확인했습니다. 최초 CJ01 이후 A03은 응답 유실 복구 시험에서 입력 42,000·결과 705 USD로 한 번 더 저장됐으며 이전 고정 평가도 보존합니다.

[전체 기준 판정](acceptance-review.md), [검증 보고서](verification-report.md), [남은 문제](remaining-issues.md), [실행 안내](execution-guide.md)를 함께 제공합니다.
