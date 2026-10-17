# 저장 guard root 중복 제거 검토

2026-10-14 소스만 읽은 검토입니다. runner·제품을 수정하지 않았고 guard·시험·서버·빌드를 실행하지 않았습니다.

**판단: 현재 선언 경로와 재귀 측정 계약에서 보관 범위 누락이나 guard 우회는 발견하지 못했습니다.** 같은 폴더와 이미 포함한 하위 폴더의 중복 합산을 제거하는 수정입니다. 실측 통과 여부나 현재 저장량은 이 검토로 확인하지 않았습니다.

## 확인한 소스

- 수정 전: `e14ac2a2f06309cc78b5e6a09ed203ee3175682aa4706c3b1f9a3226f36306a7.root-dedup-before`이며 실제 SHA256도 파일명과 같습니다.
- 수정 후: `output/enterprise-decision-implementation-20261010/run.py`, SHA256 `fe6e523c51dcacf7cabc87507e5e8c3ca1c5ea2d570d8c4fb1d34257af6b82cb`입니다.
- 상위 선언: `../run-enterprise-resume-20261010.py:17~28`과 `extra-retained-roots-20261014.json`입니다.
- 측정·중단: `../run-integration-final-gates.py:13~21`, `:24~43`, `test/support/enterprise-test-storage-budget.mjs:12~35`입니다.

## 범위 보존 근거

상위 runner는 기존 launch-plan roots, preview normative roots, 운영 기록, 추가 보존 roots를 합쳐 먼저 중복 제거합니다. 하위 runner는 같은 native/report·ACP·archive·drift 폴더 등을 다시 append하므로 현재 guard의 `sum(items.bytes)`에서 같은 실제 bytes가 중복 합산될 수 있었습니다.

이번 `run.py:54~60`은 모든 append 뒤 전체 선언 경로를 별도 `declared_roots`에 보존합니다. 경로를 absolute Path로 바꾸고 같은 경로는 set으로 합칩니다. 경로 깊이가 작은 순서로 정렬한 뒤, 이미 남긴 상위 경로의 자손일 때만 별도 root를 제거합니다. 마지막 assert는 **원래 모든 선언 경로가 최종 root 자체 또는 그 하위인지** 확인합니다. 서로 다른 형제 폴더나 다른 worktree를 임의로 제거하는 조건은 없습니다.

정식 측정 함수는 최종 각 root를 lstat/readdir로 재귀 조회하며 하위 폴더를 제외하는 filter가 없습니다. 따라서 제거한 자손 경로는 상위 root 측정에 계속 포함됩니다. symbolic link 발견은 오류이며 링크를 따라가 우회하지 않습니다. ENOENT를 0으로 보는 기존 정책도 변경하지 않았습니다. db:check의 새 drift root는 중복 제거 전에 append되며 기존/외부 drift 차단 조건도 그대로입니다.

## 상한과 실행 계약

상위 runner의 `g.cap=48*1024**3`, 기본 guard의 최소 여유 `16*1024**3`, 하위 runner 기본 예약 `(320+32)*1024**2`=352MiB는 그대로입니다. build/Next/platform 등의 기존 1GiB 예약 분기도 그대로입니다. total+reservation>cap와 free<min_free의 실패 조건, 실행 전 guard, 진행 중 5초 guard와 실패 시 소유 child 종료, postflight 검사는 변경하지 않았습니다. roots를 측정 함수 밖으로 숨기거나 예약량을 줄이지 않습니다.

자료 삭제·파일 이동·cap 확대·DB 제한 변경·child 감시 우회는 이 diff에 없습니다. 합집합 측정으로 total이 작아질 수 있다는 사실만으로 예약 축소나 상한 우회라고 해석하지 않습니다. 감소분은 동일 bytes를 중복 계산하던 부분이어야 하며 이후 실제 guard 수신증에서 원래 roots coverage와 수치를 대사해야 합니다.

## 한계

`Path.absolute()`는 symlink를 resolve하거나 `..`를 완전히 canonicalize하는 범용 정규화는 아닙니다. 현재 읽은 선언 자료는 절대 일반 경로이며 이 수정은 기존 상위 runner와 같은 Path containment 방식을 사용합니다. 임의 alias/junction/부모 이동 표기를 지원한다고 확대하지 않습니다. assert는 Python 최적화 실행에서 생략될 수 있지만 실제 호출 계약은 일반 Python이며, 이번 제거 알고리즘 자체가 각 제거 경로의 상위 포함을 확인합니다. 본 검토는 실행 조건 변경을 제안하지 않습니다.

현재 디스크 사용량·실행 중 생성량·DB 수 및 한도 실측은 하지 않았습니다. 이번 검토를 guard PASS나 전체 QA 완료 증거로 사용하지 않습니다. 실제 runner 실행은 부모 소유 작업으로 남깁니다.
