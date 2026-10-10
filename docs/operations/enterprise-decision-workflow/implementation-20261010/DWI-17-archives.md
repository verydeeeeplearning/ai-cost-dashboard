# 청구 대사 변경 전 엔진과 새 분석 계산의 식별

2026-10-11에 native 원천 정책을 확장하기 전에 기존 TCA와 계획 투영 엔진을 보관했습니다. 원문은 LF로 정규화하고 source manifest·생성기·실행 묶음의 해시를 검증합니다. 기존 보관본은 덮어쓰거나 삭제하지 않았습니다.

| 대상 | 고정 식별자 | 보관 경로 |
| --- | --- | --- |
| 변경 전 TCA | `e2b887b09c54fe6b3ace2cfcc1fbff32588d161740f7054df4046612ff924ff5` | `src/infrastructure/tca/archives/tca-e2b887.*` |
| 변경 전 계획 투영 | `aed0b33b1ab58487b7b26ee2fa7664a558d1aca48d0459c87e0e585b5e39abd5` | `src/infrastructure/tca/archives/legacy-projection-aed0b3.*` |

두 원본의 source 파일은 각각65개·110개입니다. registry는 과거 식별자를 해당 실행 묶음으로 연결하며, 알 수 없는 식별자를 현재 엔진으로 대체하지 않습니다. 해시·원문·묶음을 함께 위조하는 경우를 거부하는 시험과 기존 계획·원장 재현을 확인했습니다. native v1 원장·snapshot·TCA 문서를 실제 SQL에 저장하고 새 v2 평가 후에도 같은 문서가 재현되는 시험은 DWI-17 native 기록에 있습니다.

새 G01/G02와 G05 계산은 `scripts/decision-analysis-artifact.mjs`에서 실제 runtime 의존 소스를 추적합니다. generated `DECISION_ANALYSIS_ENGINE_ARTIFACT_HASH`를 그래프·민감도 문서와 고정 입력·지점의 지문에 연결합니다. G01/G02 호출자가 임의의 엔진 해시를 지정하지 않습니다. DWI-15가 받는 G05 evaluator의 `fixedInputManifestHash`에도 실제 분석 아티팩트가 포함됩니다.

분석 아티팩트는 두 계산 진입점을 함께 고정하는 코드 식별자입니다. 현재는 분석 job 저장·과거 분석 registry·현재 원천 권한·실제 화면 연결까지 완료한 상태가 아닙니다. 이 구분과 최종 파일 해시는 [통합 기록](analysis-20261011/result.json)을 따릅니다. 앞으로 저장된 분석 문서가 존재하는 버전을 바꿀 때는 이 원본도 별도로 보관해야 합니다.

`tca:artifact:check`, `decision:analysis:artifact:check`, `check:static`에 새 검사를 연결했습니다. 전체 `check:static`의 빌드 의존 검사까지 이번에 통과했다고 기록하지 않습니다. 이번 작업은 로컬 코드·증거이며 운영 DB와 배포는 변경하지 않았습니다.
