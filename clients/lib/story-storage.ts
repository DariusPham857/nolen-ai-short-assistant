/** Shared browser namespace for Film-scoped storyboard drafts and pending commands. */
export function storyStorageKey(filmId: string) {
  return `nolen-story-${filmId}`;
}
