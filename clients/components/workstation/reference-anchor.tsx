'use client';
import { useState } from 'react';
import type { ReferenceAssetDto } from '@nolen/contracts';
import { useWorkspaceLocale } from './workspace-locale';

/** Inspect only references bound to the saved shot; switching the anchor never changes Bible bindings. */
export function ReferenceAnchor({ references, compact = false }: { references: ReferenceAssetDto[]; compact?: boolean }) {
  const { t } = useWorkspaceLocale();
  const [selectedId, setSelectedId] = useState('');
  const selected = references.find(reference => reference.id === selectedId) ?? references[0];
  return <div className="min-w-0 space-y-2">
    <div className="nle-media-heading"><label className="text-xs text-studio-300">{t('reference')}
      {references.length > 1 && <select aria-label={t('reference')} value={selected?.id ?? ''} onChange={event => setSelectedId(event.target.value)}>
        {references.map(reference => <option key={reference.id} value={reference.id}>{reference.label}</option>)}
      </select>}
    </label></div>
    <div className="nle-frame" style={compact ? { maxWidth: 180 } : undefined}>
      {selected ? <img src={selected.mediaUrl} alt={selected.label} className="object-contain" />
        : <p className="p-4 text-center text-sm text-studio-400">{t('noReference')}</p>}
    </div>
  </div>;
}
