---
target: decision summary (src/app/page.tsx)
total_score: 26
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 2
target_identity: "file:C:\\Users\\aquap\\Desktop\\AI Cost Dashboard\\src\\app\\page.tsx"
target_fingerprint: "sha256:210cd48281bee85f4fdb789951ab5021fc014489ec1c8c024819835ba3631e08"
target_path: "C:\\Users\\aquap\\Desktop\\AI Cost Dashboard\\src\\app\\page.tsx"
timestamp: 2026-10-05T14-06-50Z
slug: src-app-page-tsx
---
Method: dual-agent (A: a19ac089d99f5d14e · B: abe59f372530ff0e3)

# Critique: decision summary (src/app/page.tsx), repair round 2

## Design Health Score

| # | Heuristic | Score | Key Issue |
|---|-----------|-------|-----------|
| 1 | Visibility of System Status | 2 | Basis notice and 'unconfirmed' tag are clear; the apply-result notice and undo appear about 650px above the clicked panel, off screen; presentation shows a different run ID in header and body. |
| 2 | Match System / Real World | 3 | Conclusion sentence and units fit finance readers; five concepts (selected, recommended, baseline, approval basis, unconfirmed) on one screen; evidence sources are workbook cell addresses. |
| 3 | User Control and Freedom | 3 | Undo, unsaved-state notice, basis toggle, budget cancel; undo requires scrolling up; basis cannot change in presentation view. |
| 4 | Consistency and Standards | 2 | One change has two buttons ('추천 조합으로 바꾸기' and '적용'); savings are quiet in KPI but green in panels; basis toggle and view toggle look identical. |
| 5 | Error Prevention | 2 | Default basis is the unconfirmed recommended mix, so the largest number is not the approval amount; presentation places the recommended range directly under the approval amount. |
| 6 | Recognition Rather Than Recall | 3 | Budget tag and chart titles keep the basis visible; the recommended-mix panel alone uses the selected basis. |
| 7 | Flexibility and Efficiency | 3 | Share link, CSV, evidence drawers, chart/table and view toggles; no persisted basis preference. |
| 8 | Aesthetic and Minimalist Design | 2 | Example notice, 7 glossary chips, basis line and 5 controls push the conclusion to y=394; basis information repeats in four places; recommended mix and savings list repeat one change. |
| 9 | Error Recovery | 3 | Restart path on calculation failure, stale-result notice, missing metrics shown with reason and hatch. |
| 10 | Help and Documentation | 3 | Screen guide, glossary chips, per-metric evidence; evidence groups do not name the workload. |
| **Total** | | **26/40** | **Acceptable** |

## Design Specificity Verdict

**LLM assessment**: Content is product-specific; the visual surface is still a generic operations dashboard.

**Deterministic scan**: `impeccable detect` on 8 markup files returned 0 findings. The components folder returned 33 advisory findings (18 radius, 7 font-size, 8 color). In scope: the presentation-view fluid type ramp (24, 20, 15, 60px end values) is not documented in DESIGN.md (real mismatch), and the KPI range marker uses a 2px radius (rule-consistent, undocumented). Browser overlay on 4 views: `repeating-stripes-gradient` is the documented `--hatch` missing-budget state (false positive; presentation view paints no stripes); `text-occlusion` at 390px targets links inside a closed `details` (false positive); `flat-type-hierarchy` at 390px counts screen-reader-only h2s (partly false; visible 18px to 22px step is 1.22). No document overflow; the context-bar action row scrolls horizontally at 390px and clips 'CSV 내보내기'.

## Overall Impression

Uncertainty is honest and every amount is traceable. The remaining problems come from showing two mixes on one screen: the presentation view mixes values from both mixes, and the apply action gives feedback outside the viewport.

## What's Working

1. Honest uncertainty: conditional pill, price status, unconfirmed tag, hatched missing budget, missing versus zero kept distinct.
2. The tipping condition is reduced to one number with the current assumption beside it; the range bar brings sensitivity into the KPI.
3. Every amount has an evidence path with formula, inputs and source.

## Priority Issues

### [P1] Presentation view shows the recommended range and run ID next to the approval amount
- **Why it matters**: Approvers quote the amount, range and run ID in meetings; values from two different mixes can enter the approval record.
- **Fix**: Label the range with its mix, or show it only inside the recommended block; show the approval (selected) run ID, not the unsaved recommended run ID.
- **Suggested command**: /impeccable harden

### [P1] Default basis is the unconfirmed recommended mix
- **Why it matters**: The largest number on screen is not the approval amount, and one panel uses a different basis.
- **Fix**: User decision keeps the recommended basis; place the approval amount at equal weight in the budget tile and remove the separate basis line.
- **Suggested command**: /impeccable clarify

### [P2] Apply-result notice and undo appear off screen
- **Why it matters**: The only scenario-changing action gives no visible feedback at the click point.
- **Fix**: Show the result and undo inside the panel or as a bottom notice with a save action.
- **Suggested command**: /impeccable harden

### [P2] Notices and controls push the conclusion down
- **Why it matters**: The order is guidance, controls, conclusion instead of conclusion first; at 390px the fold has no conclusion.
- **Fix**: Collapse the example notice into one tag, move glossary chips into the screen guide.
- **Suggested command**: /impeccable distill

### [P3] One change repeated in two panels with two button labels
- **Fix**: Merge or reduce the savings list when it repeats the recommendation; unify the label; drop green on projected savings.
- **Suggested command**: /impeccable polish

## Persona Red Flags

- Alex (FinOps): evidence groups lack workload names; the chosen basis is not kept in share links.
- Sam (screen reader): the long basis sentence is re-announced on every toggle; 28 Tab presses reach the basis toggle.
- Budget approver: the presentation view lists the recommended mix in the targets slot and omits the selected mix's per-workload choices.

## Minor Observations

- Sensitivity row 'GPU per month throughput' shows $0 without explaining the mix uses no GPU.
- Series green and orange resemble status colors.
- The five-column period table spans 1920px.
- Unselected toggle buttons look disabled.
