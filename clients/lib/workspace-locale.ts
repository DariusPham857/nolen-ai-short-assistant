export type WorkspaceLocale = 'en' | 'vi';
export const workspaceMessages = {
  studio: ['NLE Studio', 'Studio NLE'], overview: ['Overview', 'Tổng quan'],
  scenes: ['Scenes and shots', 'Cảnh và shot'], openScenes: ['Show scenes', 'Mở danh sách cảnh'],
  preview: ['Sequence preview', 'Xem trước chuỗi'], play: ['Play sequence', 'Phát chuỗi'], pause: ['Pause', 'Tạm dừng'],
  previous: ['Previous shot', 'Shot trước'], next: ['Next shot', 'Shot tiếp'], seek: ['Sequence position', 'Vị trí trong chuỗi'],
  pending: ['Pending review', 'Chờ duyệt'], keyframeOnly: ['Keyframe only', 'Chỉ keyframe'], missing: ['Missing video', 'Thiếu video'],
  selected: ['Selected · current revision', 'Đã chọn · revision hiện tại'],
  browserPreview: ['Browser preview · not the exported master', 'Bản xem trước trên trình duyệt · chưa phải phim xuất'],
  mediaError: ['Media could not be loaded. Retry or select another shot.', 'Không tải được media. Thử lại hoặc chọn shot khác.'],
  retry: ['Retry', 'Thử lại'], compare: ['Compare reference', 'So sánh reference'], reference: ['Bible reference', 'Reference trong Bible'],
  noReference: ['No bound reference for this shot', 'Shot này chưa có reference được liên kết'],
  durationMismatch: ['Clip duration differs from ShotSpec; preview trims or holds the final frame.', 'Thời lượng clip khác ShotSpec; bản xem trước cắt đoạn hoặc giữ frame cuối.'],
  story: ['Story & Bible', 'Kịch bản & Bible'], production: ['Production', 'Sản xuất'], export: ['Export', 'Xuất phim'],
  costs: ['Costs', 'Chi phí'], brief: ['Brief', 'Đề bài'], budget: ['Budget', 'Ngân sách'],
  language: ['Workspace language', 'Ngôn ngữ workspace'], filmWorkspace: ['Film Workstation', 'Không gian làm phim'],
} as const satisfies Record<string, readonly [string, string]>;
export type WorkspaceMessage = keyof typeof workspaceMessages;

/** Read a supported saved preference or use the browser language without requiring storage. */
export function resolveWorkspaceLocale(saved: string | null, languages: readonly string[]): WorkspaceLocale {
  if (saved === 'en' || saved === 'vi') return saved;
  return languages[0]?.toLowerCase().startsWith('vi') ? 'vi' : 'en';
}

/** Keep UI copy typed and leave film content and technical identifiers untouched. */
export function workspaceText(locale: WorkspaceLocale, key: WorkspaceMessage): string {
  return workspaceMessages[key][locale === 'vi' ? 1 : 0];
}
