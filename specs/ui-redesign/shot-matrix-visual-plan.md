# [PROPOSED] Shot Matrix và các card trong Film Workstation

Trạng thái **đã duyệt triển khai Production** (bước 1–3, 2026-12-02). Story, Export và Costs vẫn ở mức đề xuất. Kết quả kiểm chứng nằm trong [handoff](tasks.md#production--shot-matrix-và-inspector).

Nguồn: prototype React “The Last Light” do người dùng cung cấp, [UI-04](ui-04-plan.md), [Design System](../../docs/design/DESIGN.md), [UI Design Workflow](../../docs/design/UI_DESIGN_WORKFLOW.md), [Story Planning](../story-planning/spec.md), [Shot Review](../shot-review/spec.md) và [Export Snapshot](../export-snapshot/spec.md).

## 1. Bóc tách prototype

Prototype gồm 2.050 dòng. `App` quản lý cả fixture, lựa chọn shot, chỉnh sửa story, mô phỏng attempt, các màn hình và dialog. Phương án A cho producer đọc theo hai chiều: đọc ngang để biết một shot đang dừng ở chặng nào, đọc dọc để thấy cùng một vấn đề trên nhiều shot. Timeline của phương án C phù hợp với bước duyệt bản xuất. [DEFER] Canvas B và bộ chuyển đổi A/B/C nằm ngoài đợt này.

| Dòng trong prototype | Khối và trách nhiệm | Điểm nối trong repo |
| --- | --- | --- |
| 45–232 | Fixture, Gate 1, định dạng micros, badge | Dùng [Gate 1 hiện tại](../../clients/lib/gate1.ts), formatter từ contracts và [state badges](../../clients/components/workstation/state-badges.tsx). Fixture tiếp tục phục vụ tham chiếu thiết kế. |
| 234–612 | Lựa chọn shot, chỉnh Story/Bible, impact, duyệt và mô phỏng generation | Dùng [useStoryboardState](../../clients/components/storyboard/use-storyboard-state.ts) cùng luồng mutation và review hiện tại. Matrix nhận dữ liệu và callback. |
| 614–947 | Story và Bible | Dùng [StoryStage](../../clients/components/storyboard/story-stage.tsx), [StoryBiblePanel](../../clients/components/storyboard/story-bible-panel.tsx), findings và impact preview hiện tại. Điều chỉnh thứ tự thông tin trong các card. |
| 949–1197 | Xem chi tiết shot và thao tác | Tách giao diện Inspector khỏi [ProductionStage](../../clients/components/storyboard/production-stage.tsx). Giữ dialog Keyframe/Video Review hiện tại. |
| 1199–1400 | Phương án A, matrix theo scene | Tách `ProductionMatrix` và `ShotMatrixRow`. Mỗi hàng hiển thị Shot, Continuity, Keyframe và Video. |
| 1402–1616 | Canvas và media-first | Dùng cách biểu diễn clip theo thứ tự của C ở màn Export. |
| 1618–1771 | Export và audit | Dùng [ExportWorkspace](../../clients/components/workstation/export-workspace.tsx) cho clip, blockers, render và proof. Tách Costs thành bước phụ thuộc vào kiểm tra dữ liệu. |
| 1773–2050 | Navigation, ngân sách, dialog và toast | Dùng [FilmShell](../../clients/components/workstation/film-shell.tsx), [PinnedBudgetBar](../../clients/components/workstation/pinned-budget-bar.tsx) và dialog của workstation. |

Các chỗ cần bỏ khi chuyển từ demo sang UI thật

- `handleSimulateGenerate` dùng timer và giá mẫu ngay cả khi nhãn đổi sang LIVE. Budget của prototype cộng từ `kf`/`vid` hiện tại, khiến các lần chạy cũ biến mất khỏi tổng khi chạy lại. Dùng execution mode và budget projection từ nguồn hiện tại. [DECIDED] DEC-P02, DEC-P05, DEC-P06.
- `shots.length + 1` có thể sinh trùng ID sau khi xóa một shot giữa danh sách. Matrix chọn theo ID trong revision đã lưu. Số thứ tự trên hàng chỉ phục vụ hiển thị.
- Prototype duyệt video đồng thời gán `isSelected`, và nút xuất chỉ hiện toast. UI dùng hành động review và chọn clip hiện tại. Timeline đọc snapshot theo đúng thứ tự và dùng blockers của máy chủ. [DECIDED] DEC-P01, DEC-P08.
- Gate mẫu gắn mục tiêu 45 giây và bắt buộc mọi shot có thoại/SFX. Card Gate 1 đọc findings và mục tiêu của film/revision. Các trạng thái trong fixture chỉ dùng minh họa.

## 2. Wireframe Production

Ví dụ minh họa từ fixture, với S04 được chọn ở cột Keyframe.

```text
The Last Light   REPLAY     Ngân sách · Chi / Giữ / Chờ đối soát / Còn / Hạn mức
Story & Bible                 Production                 Export

SCENE          SHOT MATRIX                                             INSPECTOR
SC01 · 2       Shot             Continuity     Keyframe      Video     S04 · Lan Enters Doorway
SC02 · 3  ●    ▾ SC01 · Hẻm đêm                                       6s · Medium Full
SC03 · 1       S01 · 5s · Wide   Khớp           Đã duyệt      Đã chọn   [Continuity] [Keyframe] [Video]
               S02 · 4s · Macro  Khớp           Đã duyệt      Cần duyệt
               ▾ SC02 · Quán cafe                                      ┌────────────────────┐
               S03 · 6s         Đã miễn trừ    Đã duyệt      Đang chạy │  Keyframe 9:16      │
               S04 · 6s    ●    Khớp          [Cần duyệt]    Chờ KF    └────────────────────┘
               S05 · 7s         Cảnh báo       Thất bại      Chờ KF    Lần chạy · Thành công
                                                                      Kiểm duyệt · Chờ duyệt
                                                                      [Mở duyệt keyframe]
```

Nguồn wireframe: fixture trong prototype, [UI-04](ui-04-plan.md) và [Three-Pane Workstation](../../docs/design/UI_DESIGN_WORKFLOW.md#stage-3-information-architecture--spatial-layout).

- **Pane trái** hiển thị scene và số shot, bấm để mở và cuộn đến scene. Trên desktop rộng, kiểm thử ba pane ở 1440 px. Nếu inspector ép ô media quá hẹp, thu scene rail thành bộ chọn ở đầu Matrix.
- **Pane giữa** giữ cột và chiều cao các hàng nhất quán. Mỗi scene có tên, thời lượng và số shot, có thể thu gọn. Lọc trước khi nhóm để ẩn scene rỗng. Mỗi ô là một nút có tên truy cập gồm shot, chặng và trạng thái. Click hoặc Enter cập nhật shot và tab chi tiết tương ứng.
- **Card media trong ô** có thumbnail nhỏ khi có nguồn media đúng revision. Keyframe lấy ảnh hiện có. Video dùng poster nếu contract cung cấp, hoặc icon và nhãn trạng thái. Player chỉ tải cho shot đang xem trong Inspector. Ô hiển thị trạng thái chính và lý do hành động bị chặn nếu có. Inspector ghi riêng trạng thái lần chạy, kiểm duyệt và lựa chọn cho export.
- **Inspector** có một vùng preview, một khối điều kiện chặn và một hành động chính theo ngữ cảnh. Ví dụ S04 có “Mở duyệt keyframe”, S05 có chi tiết failure và bước tiếp theo theo hành động hiện tại. Prompt, model, lịch sử attempt và chi phí chi tiết nằm sau phần mở rộng. Ở 390 px, mỗi shot là một card với ba nút chặng có nhãn. Chọn nút chuyển focus sang Inspector trong luồng trang.
- **Khi lọc** giữ nguyên shot đang xem và ghi rõ nếu shot đó nằm ngoài bộ lọc. Previous/Next tiếp tục theo thứ tự story như UI-04. Khi tìm đến một shot qua deep link hoặc hành động điều hướng sẵn có, mở scene chứa shot đó.
- **Visual hierarchy** dùng zinc mờ, amber cho ô đang chọn và CTA chính, rose cho blocker, violet cho REPLAY. Mỗi trạng thái có nhãn đọc được và vòng focus rõ. Các ô chưa có media dùng placeholder cùng kích thước để hàng ổn định.

## 3. Card theo quyết định của producer

| Màn hình | Các card và nội dung ưu tiên | Hành động chính |
| --- | --- | --- |
| Story & Bible | **Scene** gồm shot có thứ tự, tiêu đề và tổng thời lượng. **Shot** gồm tóm tắt cảnh quay, thời lượng và finding có liên quan. **Reference** gồm ảnh, tên entity, tình trạng binding và các shot dùng ref. **Gate 1** đưa blockers lên đầu và cho mở đúng shot hoặc entity. Impact preview dùng chung gần thao tác lưu revision. | Đi tới blocker hoặc gửi duyệt story theo trạng thái hiện tại. |
| Production | **Keyframe/Video** trong Matrix để so sánh nhanh. **Preview** và **Điều kiện & thao tác** ở Inspector để xử lý shot đã chọn. Khi một clip đã duyệt vẫn được chọn trong lúc có attempt mới, Inspector hiển thị cả hai với nhãn riêng. | Duyệt, xem lý do chặn, hoặc mở preview generation tương ứng. |
| Timeline & Export | **Timeline** gồm clip theo đúng thứ tự snapshot, có timecode. **Sẵn sàng xuất** hiển thị blockers hoặc thông tin snapshot. **Âm thanh & phụ đề** dùng các input hiện có. **Kết quả** gồm trạng thái render và link tải đã xác thực. | Xử lý blocker hoặc xác nhận xuất snapshot. |
| Costs & Manifest | **Tóm tắt** lấy số tiền từ budget projection. **Ledger** giữ bảng theo event/attempt để tra cứu. **Manifest & báo cáo** hiển thị các tệp và nhãn evidence khi có contract. | Xem chi tiết lần chạy hoặc tải báo cáo đã có. [VERIFY] FilmShell hiện đánh dấu Costs chưa khả dụng. Kiểm tra quyền truy cập, dữ liệu ledger và artifact trước khi mở route. |

## 4. Plan triển khai và tiêu chí nghiệm thu

| Bước | Phạm vi | Nghiệm thu |
| --- | --- | --- |
| 1. Tách Matrix | [REQUIRED] Tách markup, giữ `ProductionStage` điều phối và `useStoryboardState` sở hữu selection. `ProductionMatrix` nhận rows, filter, selection và callback. `ShotMatrixRow` nhận một row và chỉ phát hiện sự kiện chọn. | Các test Production hiện có vẫn qua. Lựa chọn và tab của Inspector đúng khi nhảy từ Story, reload và đổi stage. |
| 2. Nhóm scene và card media | [REQUIRED] Thêm scene grouping, thu gọn, header cột và thumbnail keyframe theo URL hiện có. Chỉ mở rộng projection nếu có contract hỗ trợ nguồn media đúng revision. | Một scene nhiều shot vẫn đúng thứ tự. Đổi filter có empty state. Click Keyframe/Video mở đúng shot và tab. Response cũ đến sau sửa revision không ghi đè trạng thái hoặc media hiện tại. |
| 3. Inspector và màn hẹp | [REQUIRED] Tách `ShotInspector`, gom preview, điều kiện chặn và hành động. Dùng các form/dialog review hiện có. Kiểm tra bàn phím và focus ở 1440, 1024 và 390 px. | Chọn shot/tab bằng bàn phím. Blocker đọc được khi bỏ màu. Chưa duyệt keyframe thì hành động video tuân theo gate hiện tại. Review và chọn video giữ đúng hai hành động. Attempt chưa rõ trạng thái tiếp tục dùng recovery hiện tại. |
| 4. Story và Export | [REQUIRED] Bổ sung card theo nhóm ở Story/Bible và Export, mỗi màn một thay đổi độc lập. | Gate 1 dẫn đến đúng blocker. Lưu sửa đổi hiển thị impact. Export liệt kê clip theo snapshot và xử lý selection hash thay đổi bằng luồng hiện tại. Duyệt render REPLAY bằng fixture. |
| 5. Costs | [VERIFY] Xác nhận ledger đọc được qua quyền hiện tại, các trường cho thẻ tóm tắt và nguồn artifact. Làm UI khi đủ dữ liệu hoặc ghi rõ contract còn thiếu. | Dữ liệu khớp projection và ledger cho cùng film. Attempt thất bại hoặc asset bị reject vẫn tra được khoản phí đã ghi. Nhãn REPLAY và loại evidence khớp nguồn. |

[DECIDED] Các thay đổi hành vi đi cùng test theo [ENG-DEC-002](../../docs/development/ENG-DEC-002.md). Chạy typecheck, lint và các test hiện tại trong [UI navigation](../../tests/e2e/ui-navigation.spec.ts), [Story](../../tests/e2e/story.spec.ts) và [Shot Review/Export](../../tests/e2e/shot-review.spec.ts). Bổ sung ca mới cho grouping, selection và media đúng revision nếu các test hiện có chưa bao phủ.

Đánh đổi chính là mật độ hàng so với kích thước preview. Nếu thumbnail làm hàng quá cao hoặc tải media từng hàng vượt khả năng của projection hiện có, giữ thumbnail keyframe nhỏ hoặc placeholder rồi chuyển preview video sang Inspector. Nếu cần thay đổi contract để mở Costs, dừng bước Costs ở thiết kế và đưa phụ thuộc vào plan riêng. Với hai kỹ sư, một người có thể làm Matrix và Inspector, người còn lại tiếp tục Story hoặc Export sau khi thống nhất hành vi selection và dữ liệu đầu vào. Duyệt wireframe Production trước khi bắt đầu bước 1.
