'use client';
import { useState } from 'react';
import { ApiResponseError, type WorkspaceErrorValue } from '../../lib/api';
import { useWorkspaceLocale } from './workspace-locale';

const summaries: Readonly<Record<string, readonly [string, string]>> = {
  VERSION_CONFLICT: ['The current version changed. Reload before continuing.', 'Phiên bản hiện tại đã thay đổi. Tải lại trước khi tiếp tục.'],
  STALE_REVISION: ['The story revision changed. Reload and review it.', 'Phiên bản kịch bản đã thay đổi. Tải lại và kiểm tra.'],
  STALE_SELECTION: ['Clip selection changed. Review it before exporting.', 'Lựa chọn clip đã thay đổi. Kiểm tra lại trước khi xuất.'],
  CURRENT_APPROVAL_REQUIRED: ['Current story approval is required.', 'Cần phê duyệt kịch bản hiện tại.'],
  KEYFRAME_APPROVAL_REQUIRED: ['Approve a compatible keyframe first.', 'Duyệt keyframe tương thích trước.'],
  BUDGET_EXCEEDED: ['The reservation exceeds the film budget.', 'Khoản giữ vượt ngân sách phim.'],
  FILM_BASIS_CHANGED: ['Film inputs changed. Review the story before saving.', 'Thông tin phim đã thay đổi. Kiểm tra kịch bản trước khi lưu.'],
  DATABASE_UNAVAILABLE: ['The local database is unavailable. Try again after recovery.', 'Cơ sở dữ liệu cục bộ chưa sẵn sàng. Thử lại sau khi khôi phục.'],
};

/** Translate known API codes while retaining the safe original message on demand. */
export function WorkspaceError({ value }: { value: WorkspaceErrorValue }) {
  const { locale, copy } = useWorkspaceLocale();
  const [expanded, setExpanded] = useState(false);
  const original = typeof value === 'string' ? value : value.message;
  const code = value instanceof ApiResponseError ? value.code : undefined;
  const summary = code && locale === 'vi' ? summaries[code]?.[1] : undefined;
  const uncertain = summary && original.includes('Outcome is uncertain; retry the same request.');
  return <span>{summary ?? copy(original)}{uncertain && <> {copy('Outcome is uncertain; retry the same request.')}</>}{code && <>
    {' '}<button type="button" aria-expanded={expanded} onClick={() => setExpanded(open => !open)}
      className="underline underline-offset-4">{copy('Diagnostic details')}</button>
    {expanded && <span className="mt-1 block break-words text-xs text-studio-400">{code} · {original}</span>}
  </>}</span>;
}
