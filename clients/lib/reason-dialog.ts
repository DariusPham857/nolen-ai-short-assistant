/** Matches `reviewAssetSchema.reason` max length (`packages/contracts/src/assets.ts`). */
export const ASSET_REVIEW_MAX_REASON_LENGTH = 1000;

/** Matches `waiverSchema.reason` (`text`) max length (`packages/contracts/src/story.ts`). */
export const WAIVER_MAX_REASON_LENGTH = 2000;

export const MAX_REASON_LENGTH = ASSET_REVIEW_MAX_REASON_LENGTH;

export interface ReasonValidationResult {
  valid: boolean;
  trimmed: string;
  error: string | null;
}

/** Validates producer confirmation/audit reason input against the active contract limit (UI-AT-04). */
export function validateReasonInput(
  requireReason: boolean,
  raw: string,
  maxLength: number = MAX_REASON_LENGTH,
): ReasonValidationResult {
  const trimmed = raw.trim();
  if (requireReason && trimmed.length === 0) {
    return {
      valid: false,
      trimmed: '',
      error: 'A non-empty reason is required.',
    };
  }
  if (trimmed.length > maxLength) {
    return {
      valid: false,
      trimmed,
      error: `Reason must be ${maxLength} characters or fewer.`,
    };
  }
  return {
    valid: true,
    trimmed,
    error: null,
  };
}
