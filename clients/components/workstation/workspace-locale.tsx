'use client';
import { createContext, useContext, useEffect, useState } from 'react';
import { workspaceCopy } from '../../lib/workspace-copy';
import { resolveWorkspaceLocale, workspaceText, type WorkspaceLocale, type WorkspaceMessage } from '../../lib/workspace-locale';

const LocaleContext = createContext<{ locale: WorkspaceLocale; setLocale: (locale: WorkspaceLocale) => void }>({ locale: 'en', setLocale: () => {} });
const storageKey = 'nolen.workspace.locale';

/** Provide one locale across routes without coupling language changes to film controllers. */
export function WorkspaceLocaleProvider({ children }: { children: React.ReactNode }) {
  const [locale, updateLocale] = useState<WorkspaceLocale>('en');
  useEffect(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem(storageKey); } catch { /* Storage can be disabled. */ }
    updateLocale(resolveWorkspaceLocale(saved, navigator.languages));
  }, []);
  useEffect(() => { document.documentElement.lang = locale; }, [locale]);
  function setLocale(next: WorkspaceLocale) {
    updateLocale(next);
    try { localStorage.setItem(storageKey, next); } catch { /* In-memory preference still works. */ }
  }
  return <LocaleContext.Provider value={{ locale, setLocale }}>{children}</LocaleContext.Provider>;
}

/** Expose typed translations to workspace controls and dialogs. */
export function useWorkspaceLocale() {
  const context = useContext(LocaleContext);
  return { ...context, t: (key: WorkspaceMessage) => workspaceText(context.locale, key), copy: (english: string) => workspaceCopy(context.locale, english) };
}

/** Explicit language choice, persisted where browser storage permits. */
export function WorkspaceLanguageSwitch() {
  const { locale, setLocale, t } = useWorkspaceLocale();
  return <div role="group" aria-label={t('language')} className="flex gap-1 rounded border border-studio-700 p-1">
    {(['vi', 'en'] as const).map(value => <button key={value} type="button" aria-pressed={locale === value}
      onClick={() => setLocale(value)} className={`min-h-9 rounded px-2 text-xs ${locale === value ? 'bg-studio-700 text-studio-100' : 'text-studio-400'}`}>{value.toUpperCase()}</button>)}
  </div>;
}
