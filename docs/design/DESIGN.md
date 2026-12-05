# Neon Glass Cinema — Design System

[DECIDED] Approved 2026-12-05 for the application and prototype. Supersedes the previous zinc/amber branding and prohibition on atmospheric blue/violet gradients. Sources: [approved scope](../../specs/neon-glass-cinema/spec.md), [PRD §16](../PRD/PRD_AI_Short_Film_Assistant_v1.0.md), [UI-002](../../specs/ui-redesign-v2/spec.md). The user's supplied Neon Glass Cinema prompt is the visual direction; ui-ux-pro-max glassmorphism/contrast and reduced-motion guidance informed its application to an editor.

## Tokens and type
[DECIDED] Palette revision approved by the user: navy #222663 for the main background and dark surfaces; primary #5048CA for interaction and the main light beam; lavender #B5A8D9 for glass edges, focus and secondary text; orchid #C14FBF for at most one most-important action per screen. Cyan and electric blue are removed. Derived void #09091C, midnight #141638, glass #24254D and text #F6F2FC keep the editor readable. Orchid actions use dark text #12082A (white does not meet AA). Primary actions retain white text. Neon is light and accent rather than a large surface fill. Disabled text may be lower contrast; active labels may not.

Sora headings, Inter body, existing Geist Mono for currency/timecode/hash. Fonts self-hosted with SIL OFL licenses. Screen headings 28–40px; tools 12–14px. No oversized landing-page hero in the workstation. All domain status identifiers and Film content remain unchanged under VI/EN.

## Surface and motion
Panels: 28px radius (20px mobile), thin luminous border rgba(181,168,217,.25), subtle top reflection and a dark readability scrim above translucent glass. Main panels use 24px backdrop blur, with an opaque navy fallback. Fields 16px radius, inset navy; buttons/pipeline pills fully rounded. Avoid nested blur on small cards.

Two CSS light layers behind the app drift over 24 seconds; media remains on neutral black. Interactive transitions 240–320ms, no bounce, no animation dependency. Reduced-motion disables decorative animation and transitions. Never blur or glow financial numbers or error text.

## Meaning and accessibility
Emerald = approved/succeeded; amber = reserved/pending/warning; rose = rejected/error/over-budget; violet = explicitly labeled REPLAY. Lavender indicates focus/active selection, not approval. Maintain separate story/attempt/asset review states and explicit approval controls.

Normal text >=4.5:1 on the rendered background; keyboard focus and active controls visibly distinct. Controls retain accessible names and touch targets; tables retain all authoritative cost data. Five pinned budget values: Spent, Reserved, Pending, Available, Limit. No hidden financial/provenance warnings for visual simplicity.

## Layout
Maximum workspace width 1680px; focused compact screens 1100px. NLE preview + contextual inspector above timeline; scene list is an explicit drawer rather than a permanent third column. Inspector sections: Shot / Continuity / Actions. Actions is initially visible to retain review access. Mobile inspector opens by request; recovery notices remain visible. Story/Bible retains editable content and collapsed sections; Planning tools groups auxiliary actions, while save and approval remain separate.

All Films, Create/Quick Create, Brief/Edit, Budget, Export, Costs, Unlock and dialogs share the same tokens. No new landing page. Keep all six pipeline stages, gate reasons, live budget and VI/EN. Use existing line icons, no decorative emoji or fabricated production metrics.
