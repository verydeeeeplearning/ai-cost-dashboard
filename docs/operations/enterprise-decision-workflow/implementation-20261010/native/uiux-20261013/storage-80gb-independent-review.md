# 80GB 상한 전환 독립 검토

2026-10-14 읽기 전용 검토입니다. 제품·시험·runner를 수정하지 않았고 시험·빌드·서버를 실행하지 않았습니다.

**판단: 승인된 십진 80GB 전환 범위에 맞습니다. 상한 외 조건을 완화하거나 보호 경로를 제외한 변경은 확인되지 않았습니다.** 실제 저장량이나 후속 실행의 guard 통과는 이 검토 대상이 아닙니다.

## 승인과 원문 보존

`storage-cap-80gb-approval.json`은 사용자의 “아예 80GB로 진행하자”와 승인 시각을 기록합니다. 이전 상한은 51,539,607,552B(48GiB), 새 상한은 **80,000,000,000B**입니다. 80GiB로 환산하지 않았습니다.

승인 기록의 7개 보존 원문 파일을 실제 SHA256로 대사했으며 모두 기록 hash와 일치했습니다. 현행 7개 파일과 각각의 보존본을 비교했습니다.

## 변경 범위 대사

| 파일 | 확인한 변경 |
| --- | --- |
| `test/support/enterprise-test-storage-budget.mjs` | maxTotalBytes만 `48 * GiB`에서 `80_000_000_000`으로 바뀌었습니다. |
| `test/unit/support/enterprise-test-storage-byte-count.test.ts` | 상한 시험 제목과 기대 상한·경계 fixture 크기·logicalBytes만 80GB로 바뀌었습니다. |
| `output/token-supply-chain-final-quality-20261013/run.py` | 필요한 cap 검증값과 해당 안내만 바뀌었습니다. |
| `../run-enterprise-resume-20261010.py` | 승인 주석과 g.cap만 바뀌었습니다. |
| `EVID/run.py` | 설명과 cap assert만 바뀌었습니다. |
| `docs/plans/uiux-diagnostic-improvements/acceptance.json` | 최상위 storageCapBytes와 **UXA-004.given만** 바뀌었습니다. |
| `docs/plans/uiux-diagnostic-improvements/task-ledger.json` | 최상위 storageCapBytes만 바뀌었습니다. |

JSON은 변경 허용 필드를 메모리에서 보존본 값으로 되돌린 뒤 전체 객체를 깊이100으로 직렬화하여 비교했습니다. acceptance와 task-ledger 모두 나머지 전체 객체가 정확히 같았습니다. status/evidence/수용 결과/선행/담당/시험 조건을 변경하지 않았습니다.

## 유지된 보호 조건

DB 최대8개, 각512MiB, 최소 여유16GiB는 유지됩니다. byte-count 시험은 상한과 정확히 같은80,000,000,000B를 허용하고 예약1B 추가 시 TEST_STORAGE_TOTAL 거부를 유지합니다. 다른 시험의 symbolic link/junction 거부, ENOENT 이외 오류 전파와 정확한 파일 크기 계산도 그대로입니다.

상위 중앙 runner의 root 목록 및 추가 보존 roots 연결은 변경하지 않았습니다. output adapter의 ADAPTER root 포함 검사와 단계별 예약, 시작 전 guard·후속 guard·guardStopped/postflightError 처리도 유지됩니다. EVID UI runner의 root/실행 계약도 상한 assert 외에 바뀌지 않았습니다. 기본352MiB 및 coverage768MiB/build1GiB 등 원래 예약을 축소하지 않았습니다. 과거48GiB 승인·원문·실패 기록을 삭제하지 않았습니다.

## 이미 존재하는 RED/GREEN 증거

`run-02689403-5ca8-41df-9876-9f1295513ca3/storage-80gb-red.log`는 **1FAIL/6PASS**이며 상한 기대값과 기존 제품 값의 불일치에서 실패했습니다. `run-96d507a7-912c-4038-8d62-2ca8b55d6d89/storage-80gb-green.log`는 **7PASS**를 기록합니다. 이는 부모가 실행한 집중 상한 시험 결과이며 본 검토에서 재실행하지 않았습니다. 전체 품질·실제 디스크 여유·후속 서버 완료로 확대하지 않습니다.

## 검토 시점 현행 SHA256

| 파일 | SHA256 |
| --- | --- |
| budget.mjs | `d8b01fdfdd9c1d0e705c0359941c74f980f2bdae23149000072052a6b1086fb6` |
| byte-count.test.ts | `a96b03c7f9abb9f965cc5f71b76604cf10f9da0e557febff34b8596303f2dd62` |
| output adapter run.py | `5ab41aa63b0326f5157cba062424796ca8b95877eaf5d95774a921e7886d3901` |
| 중앙 run-enterprise-resume | `1421f71b6bcf880c701408306459efd491ef457b90351a85db9838a204be6a41` |
| EVID UI run.py | `6b45422cd3666405a58c3b2fcca530aefcd4d7db4181a798dc3ef94c127f491b` |
| acceptance.json | `a4d6fa353438838e7931e1ce0363fd0d0d7e816734033d7245f3a5c5097b5b65` |
| task-ledger.json | `42587210449a97fb3ddc2fac56c43b49fc0c67be5f3501f7167a648d10268fa9` |

EVID는 이 문서가 있는 `docs/operations/enterprise-decision-workflow/implementation-20261010/native/uiux-20261013`입니다. 전환이 적절하다는 판단은 과거48GiB 중단 결과를 PASS로 바꾸지 않습니다.
