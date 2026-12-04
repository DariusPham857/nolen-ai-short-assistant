# T-033 same-film protocol · EP07-LAMP-720-v1

Status: MODELED_ONLY protocol frozen for the T-034 estimate. OBSERVED is deferred.

Source: [EP-07 plan](../ep07-reporting-plan.md), [PRD FR-13 and DEC-P09](../../docs/PRD/PRD_AI_Short_Film_Assistant_v1.0.md), [Financial Integrity](../financial-integrity/spec.md).

## Frozen inputs

[DECIDED] **A Lamp for Tomorrow.** Make a Vietnamese product short about a repaired amber desk lamp turning a cluttered workbench into a quiet reading corner. Preserve one brass gooseneck, one amber cone shade, the same braided black cable, and an olive sleeve without a visible face. Keep the warm workshop palette. No external logos or stock inserts.

[DECIDED] Use six ordered 5-second shots. Deliver a 30-second H.264 MP4, 720 × 1280 (9:16), 30 fps, with Vietnamese voice-over, one instrumental music bed and identical readable Vietnamese captions. Both arms use the same operator-owned reference images, WAVs, crop guide and cue timings. The live-run bundle must record their SHA-256 hashes and rights attestations before dispatch. Captions may be imported or entered from the same cue sheet.

| Shot | Time | Image and movement | VO and caption cue |
| --- | --- | --- | --- |
| S01 | 00:00–00:05 | Static wide view of the dim workshop and intact lamp. A held still or subtle crop is allowed. | Chiếc đèn cũ vẫn nằm trên bàn. |
| S02 | 00:05–00:10 | Olive sleeve wipes the amber shade. The black cable stays in place. | Tôi lau lớp bụi trên chụp đèn. |
| S03 | 00:10–00:15 | Close view of a hand plugging in that same braided cable. | Sợi dây cũ vẫn còn chắc. |
| S04 | 00:15–00:20 | The lamp switches on. The warm light spreads across the workbench. | Rồi ánh sáng bật lên. |
| S05 | 00:20–00:25 | The same sleeve opens a book under the light. No change in lamp geometry. | Góc bàn trở thành chỗ đọc sách. |
| S06 | 00:25–00:30 | Static product close on the lit lamp and book. A held still or subtle crop is allowed. | Một chiếc đèn, thêm một ngày mới. |

## Execution and acceptance

[DECIDED] Compare **Nolen** (Gemini keyframes, Runway Gen-4 Turbo motion, FFmpeg static shots and assembly) with **Invideo Plus** (one-seat web workspace using in-platform image and video generation and its timeline editor). Both arms create one keyframe per shot and generate motion for S02–S05. Permit that same still treatment in Invideo. The budgeted retry case allows one additional image and one additional 5-second video per arm, shared across the film. Each arm gets one comparable run and the same operator time cap of 90 minutes. Time starts when the frozen inputs are opened and ends when the submission is delivered or the cap is reached. Record operator and generation/wait time separately. Keep provider-specific prompts and substitutions in the run record. The planned pairing measures these two workflows with their named models. Model choice and platform effects cannot be isolated from one another.

[DECIDED] Producer sign-off requires all six shots in order, matching character wardrobe and product continuity, no visibly distracting generation defects at normal playback, audible VO over music, matching readable captions, the specified technical format, and documented commercial rights or permissions for every used asset. Use the same checklist before reading costs. Record rejected shots and remediation. If a platform cannot implement a required input, output or acceptance condition, record the reason and mark the pair `NOT_COMPARABLE`. If the time or retry cap is reached without approval, keep the partial cost and mark the film incomplete.

## Cost boundary and evidence

[DECIDED] Measure direct production charges from the first billable attempt through completed delivery or stop, including planning/agent, generated audio, rendering, failed/rejected attempts and retries whenever charged. Treat identical pre-supplied assets and human labor as outside this USD subtotal and report human time separately. Record taxes, subscription commitment and top-ups separately. For prepaid credits, allocate the fee across included credits at the documented rate and report the cash commitment separately. Apply no promos or free balances in the comparison model. Record any actual grants, net cash paid, usage and allocated cost separately in an eventual run.

[VERIFY] A later `OBSERVED` result requires the input bundle and checksums, platform/plan and model IDs, dated job/attempt IDs and statuses, pre/post usage or invoices, settled amounts, pending/disputed liabilities, time, the final exports and their hashes, approval notes and licenses. Reconcile Nolen charges against the ledger and T-031 evidence. Unverified or outstanding charges stay explicit and must not be treated as zero. Until both outputs and costs are comparable, the report stays `MODELED_ONLY`.

[DEFER] Additional fixed-model/router arms and ablations belong to a separate experiment. This protocol implements the two-arm all-in-one comparison under FR-13.
