# 현재 공유·출력 실패 추가 조사

2026-10-14 source149 동결 중 읽기 전용 조사입니다. 수정·시험·서버·빌드를 수행하지 않았습니다. 현재 실행은 `fixture-suites-c076122d-3e7f-4835-a1d8-e79852cea601`이며 아래 내용은 완료된 개별 실패만 다룹니다. exports 전체 단계는 아직 확정하지 않습니다. 기존 403/500 안내의 의미는 `shares-error-contract-triage.md`, `evidence-rights-revocation-triage.md`를 참조합니다.

## 공유: 최종 1PASS/3FAIL의 추가 실패

`shares.spec.ts:209`의 회원 자격 회수 시험은 **:226**에서 alert에 `404`를 기대했지만 다음 실제 안내를 받았습니다.

> 요청을 처리하지 못했습니다. 표시 결과를 초기화했습니다. 현재 권한과 기록을 다시 확인하세요.

trace network는 회수 전 share GET200과 회수 후 **GET404**를 기록합니다. `server-command-error-view.tsx`의 기본 업무 안내와 숫자 assertion의 차이입니다. 따라서 현재 회원 자격을 잃었는데 조회가200으로 허용된 실패는 아닙니다. 시험이 중단되어 :227 metadata 제거, :228 counts 불변, :229 캡처·증거 저장은 미검증입니다. 이 항목들을 없애지 않은 상태에서 정확한 업무 안내 기대를 맞추는 최소 시험 수리가 후보입니다. 404 은폐 정책 자체를 403/200으로 바꾸지 않습니다.

앞선 공유 :160의403, :179의500 실패는 기존 조사와 같습니다. 이후 :194의500은 도달하지 않았으므로 잠재 표시 불일치입니다. 최종 공유 결과는 `fixture-shares.log`에 1PASS/3FAIL로 기록됐습니다.

## 출력 첫 시험: 숫자 안내 문제가 아닌 null receipt 경로

`exports.spec.ts:90`의 첫 시험은 **receipt helper :44**에서 기대HTTP200 대신400을 받았습니다. trace network에 실제 요청 경로가 다음처럼 있습니다.

```text
GET400 /api/organizations/<합성 조직>/enterprise/review-exports/null
```

동일 trace에는 정상 생성 POST201이 있습니다. 시험은 S09 `/enterprise/synthetic-server/screens/reviews`에서 출력 저장 뒤 download helper를 호출합니다. receipt helper(:38)는 페이지 URL의 `exportId`를 강제 non-null로 취급합니다. 하지만 실제 null 값은 TypeScript `!`로 바뀌지 않아 `/null`로 전송됩니다.

`server-review-output-client.tsx:61`의 remember는 receipt ID를 고정 대상별 sessionStorage에 저장하며, **P01 `/enterprise/synthetic-server/review-output`에서만** URL의 exportId를 갱신합니다. S09 화면은 이 URL 갱신 대상이 아닙니다. 따라서 S09에도 URL exportId가 반드시 있다는 시험 helper의 전제가 현재 계약과 맞지 않습니다. 이는 실제400 입력 검증이 잘못됐다는 증거가 아니며 backend를 null ID에 관대하게 만드는 수리는 금지합니다.

최소안은 시험 helper가 실제 저장 receipt를 명시적인 P01 링크의 검증된 exportId 또는 실제 UI receipt에서 읽도록 하는 것입니다. ID가 없으면 요청 전 명확하게 실패하고, 이후 backend receipt200·실제 파일 다운로드·SHA256·원본 복원·renderer 재호출 없음·counts·CSV 원문 검증을 그대로 유지해야 합니다. 제품이 S09 URL에 exportId를 억지로 붙이거나 stats의 아무 최신 receipt를 고르는 방식은 권하지 않습니다. 시험 후반의 고정 대상과 재방문 계약을 유지해야 합니다.

이 첫 실패는 PDF·CSV·원본 복원 전체 여정을 끝내지 못했습니다. 생성 POST201이 있다는 이유로 모든 export oracle을 통과로 표시하지 않습니다.

## 출력의 추가 완료 실패

조사 도중 `fixture-exports.log`와 각 error-context에서 다음 개별 실패도 확인했습니다.

- **exports.spec.ts:134, 실제 :151:** alert에403을 기대하지만 실제 한국어 권한·초기화·재확인 안내를 받았습니다. 이후 report/receipt 제거·파일 형식 보존·GET/download/replay403·제한 projection 검증은 중단됐습니다. 보안 assertion을 유지한 표시 기대 수리만 검토합니다.
- **exports.spec.ts:186, 실제 :193:** alert에503을 기대하지만 실제 서버 오류·초기화·현재 기록/같은 요청 확인 안내를 받았습니다. 이후 auditFailure500·rollback counts·같은 key/bodyHash·성공 receipt·원본 복원 검증은 중단됐습니다. 같은 시험의 후속500 assertion은 미도달이므로 실제FAIL로 추가 계산하지 않습니다.

나머지 진행 중 시험은 실패로 확정하지 않았습니다. 위 후속 실패들의 backend/cache 무결성은 정확한 HTTP/저장 oracle을 끝까지 실행한 결과가 필요합니다.

## 식별과 변경 경계

현재 exports.spec.ts SHA256는 `ea074a35f781e3e93af8b2f448e707234e6f668ab01a45809740b20779bb4fef`, server-review-output-client.tsx는 `d0c4742d9256cb853039c1d305307b4d693612d3b8a2b29b29ef29ebb219cc96`입니다. shares·공통 오류 표시 hash는 이전 조사에 기록했습니다. source149 전체 동일성을 이 hash만으로 독립 검증했다고 주장하지 않습니다.

모든 제안은 부모 QA 종료와 별도 수정 승인 뒤의 최소 시험 계약 수리 후보입니다. 현재 제품 권리 검사·HTTP400/403/404·동일 명령·bytes/hash·counts oracle을 완화하거나 skip/timeout 증가로 PASS를 만드는 변경은 포함하지 않습니다.
