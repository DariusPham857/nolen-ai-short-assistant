import { apiErrorSchema } from '@nolen/contracts';

/** Safe public API failure keeps its machine code for translated workspace messages. */
export class ApiResponseError extends Error {
  readonly code: string | undefined;
  constructor(message: string, code?: string) { super(message); this.name = 'ApiResponseError'; this.code = code; }
}
export type WorkspaceErrorValue = string | Error;

/** Preserve only the validated public envelope; arbitrary exception bodies never reach the interface. */
export async function readApiFailure(response: Response): Promise<ApiResponseError> {
  const body: unknown = await response.json().catch(() => null);
  const parsed = apiErrorSchema.safeParse(body);
  return parsed.success ? new ApiResponseError(parsed.data.error.message, parsed.data.error.code)
    : new ApiResponseError('Request could not be confirmed. Try again.');
}

/** Backward-compatible string reader for screens outside the workspace redesign. */
export async function errorMessage(response: Response): Promise<string> {
  return (await readApiFailure(response)).message;
}
