# T-034 judge brief · Same-film cost estimate

**MODELED_ONLY** · EP07-LAMP-720-v1 · quotes checked 2026-12-04 · USD before tax

Source: [Frozen same-film protocol](same-film-protocol.md), [PRD FR-13 and DEC-P09](../../docs/PRD/PRD_AI_Short_Film_Assistant_v1.0.md).

Both workflows deliver the same six-shot, 30-second vertical short with the same VO, music and captions. The model budgets six keyframes and four 5-second motion clips. Two held or gently cropped stills complete the sequence. The retry case adds one chargeable image and one chargeable 5-second motion attempt, including the cost of a discarded attempt if it is billed.

| Workflow | First-pass cost | With one image and one video retry |
| --- | ---: | ---: |
| Nolen · Gemini 3.1 Flash Image (1K) + Runway Gen-4 Turbo | **$1.402** · 6 × $0.067 + 20 × $0.05 | **$1.719** · 7 × $0.067 + 25 × $0.05 |
| Invideo Plus · Nano Banana Pro + Seedance 2.5 (720p) | **$2.868 allocated** · 239 credits × $0.012 | **$3.570 allocated** · 297.5 credits × $0.012 |

**Price inputs.** Google quotes approximately $0.067 per 1K output image for standard Gemini 3.1 Flash Image. This excludes Gemini input tokens and text/thinking output where incurred. Runway lists 5 credits per second for Gen-4 Turbo and $0.01 per API credit. Invideo lists approximately 2.5 credits per Nano Banana Pro image and 56 credits per 5-second 720p Seedance 2.5 clip. Invideo Plus showed **$288 billed annually** for one seat with 2,000 credits per month. $288 ÷ 24,000 credits gives $0.012 per credit assuming full use of each month's allowance. First pass uses 6 × 2.5 + 4 × 56 credits. With retries it uses 7 × 2.5 + 5 × 56 credits. This annual offer and utilization are assumptions. The cash commitment to the shown plan is $288. [Google pricing](https://ai.google.dev/gemini-api/docs/pricing#gemini-3.1-flash-image) · [Runway API pricing](https://docs.dev.runwayml.com/guides/pricing/) · [Invideo pricing](https://invideo.io/pricing/)

**Cost boundary.** Script, reference images and licensed audio are supplied equally. No paid agent, TTS, stock media or extra post-processing is modeled. Local FFmpeg incurs no vendor API fee. Invideo states that manual editing and exports consume no credits. Hardware, operator time, taxes, FX, top-ups and unpriced ancillary costs are outside these subtotals. Any actual billed retries, failed attempts, or pending balances require reconciliation. [Invideo credit policy](https://help.invideo.io/en/articles/11528140-invideo-plans-and-credits-everything-you-need-to-know) · [Nolen financial evidence](../financial-integrity/spec.md)

**Evidence status.** No paired production run, receipt or measured quality/time was used in this estimate. Actual costs, pending liabilities and completion times are unknown. A realized savings claim requires two approved comparable outputs and reconciled costs under the [frozen protocol](same-film-protocol.md).
