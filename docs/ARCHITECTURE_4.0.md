# Escape Lava 4.0 — Architecture & Swarm Contract

Read this file AND `.agents/skills/game-ui-ux/SKILL.md` before writing code.
Branch: `feat/v4-hub`. **Do not commit, push, switch branches, or run `git stash/reset/checkout`.** The orchestrator commits.

## Big picture

```
index.html
 ├─ #game-container   Phaser game (2D modes) — unchanged engine
 ├─ #ui-root          DOM hub + overlays (NEW, sits above the canvas)
 └─ 2.5D overlay      Three.js runner (lazy-loaded)
```

- The **hub is DOM** (HTML/CSS/TS), not Phaser text. `MenuScene` becomes a thin backdrop scene that calls `showHub()`.
- **Every mode starts only via** `launchMode(modeId, setup)` in `src/app/launcher.ts` and returns via `returnToHub()`.
- The hub is rendered **only from** `MODES` in `src/modes/registry.ts`.
- All strings via `t()` from `src/core/i18n`. All colors/sizes via tokens.

## Navigation (IA)

Home → { Continue, Play, Arsenal, Records, Profile, Settings }
Play → category tabs { Solo, Arcade, Versus, Workshop } → mode cards → Setup (if mode has `setup` options) → launch.

Screen ids: `home | play | setup | arsenal | records | profile | settings` (see `src/app/router.ts`).
Screens register themselves: each screen module exports `register()` that calls `registerScreen(id, factory)`.
`src/ui/screens/index.ts` (owned by app-shell) imports every screen and calls all `register()`.

## Shared contracts (orchestrator-owned; do not change signatures)

| File | Purpose |
|---|---|
| `src/modes/types.ts`, `src/modes/registry.ts` | Mode descriptors |
| `src/app/router.ts` | `registerScreen`, `navigate`, `back`, `replace`, `refresh`, `hideAll`, `setUiRoot` |
| `src/app/launcher.ts` | `launchMode`, `returnToHub`, `continueLast` (bodies implemented by app-shell) |
| `src/core/i18n/index.ts` | `t`, `getLang`, `setLang`, `onLangChange`, `formatNumber` |
| `src/core/profile/index.ts` | profile summary, settings, records, xp (bodies implemented by core-profile) |
| `src/ui/dom.ts` | `h()`, `icon()`, `clear()` |

## CSS class vocabulary (implemented by design-system in `src/ui/styles/*.css`; used by all screens)

Layout: `el-screen` (full viewport, safe-area padding, grid rows header/body/footer), `el-screen__header`, `el-screen__body`, `el-screen__footer`,
`el-stack` (vertical flex, gap `--el-space-4`; modifiers `--sm --lg`), `el-row` (horizontal flex, gap, wrap; `--between --center`), `el-grid` (auto-fill cards min 240px).

Typography: `el-display-xl` (64px), `el-display-lg` (48px), `el-title` (24px), `el-subtitle` (18px), `el-body` (16px), `el-caption` (12–13px, muted), `el-overline` (12px uppercase tracking, muted), `el-muted`, `el-num` (tabular numbers, display font).

Controls:
- `el-btn` + `--primary | --secondary | --ghost | --danger` + size `--sm | --lg` + `--icon` (square) + `--block` (full width). Content: optional `icon()` + `<span>` label + optional `.el-kbd`.
- `el-card` + `--interactive | --selected | --locked`; parts `el-card__media`, `el-card__title`, `el-card__desc`, `el-card__meta`, `el-card__footer`.
- `el-tabs` (role=tablist) > `button.el-tab` (role=tab, `aria-selected`).
- `el-segmented` > `button` with `aria-pressed="true|false"`.
- `el-stepper` > `button[data-step="-1"]`, `output.el-stepper__value`, `button[data-step="1"]`.
- `el-field` (label + control column), `el-field__label`, `el-field__hint`.
- `input.el-slider[type=range]`, `input.el-input`, `label.el-toggle > input[type=checkbox][role=switch] + span.el-toggle__track`.
- `el-badge` + `--accent | --info | --success | --danger | --neutral`.
- `el-progress` > `el-progress__fill` (width via inline style).
- `el-list` > `el-list__row` (+ `--highlight`), parts `el-list__rank`, `el-list__name`, `el-list__value`.
- `el-modal` (backdrop) > `el-modal__panel`; `el-toast-host` > `el-toast` (+ `--success | --danger`).
- `el-kbd` key hint chip, `el-icon` svg, `el-divider`, `el-skeleton`.
- HUD (in-game DOM overlays later): `el-hud`, `el-hud__chip`, `el-hud__bar`.

Theme switch: `document.documentElement.dataset.theme = 'obsidian' | 'bright'`.

## i18n key conventions

`app.*`, `nav.*` (home/play/arsenal/records/profile/settings/back/continue), `category.<id>.title|desc`,
`mode.<camelId>.title|desc` (see registry), `setup.*` (incl. `setup.ai.level1..5`, `setup.matchType.*`, `setup.format.*`, `setup.allies`, `setup.enemies`, `setup.start`),
`difficulty.<ENUM>` (VERY_EASY..EXTREME), `home.*`, `play.*`, `arsenal.*`, `records.*`, `profile.*`, `settings.*`, `common.*` (coins, meters, floor, time, locked, equip, equipped, buy, notEnough, empty).
Screen agents: if a key you need is missing, add it to BOTH `src/locales/ru.ts` and `en.ts` **only in a clearly marked block** `// --- <your-agent-id> ---` at the end of the object, to avoid edit collisions.

## File ownership (swarm wave 1) — edit ONLY your files

| Agent | Owns (create/edit) |
|---|---|
| `design-system` | `src/ui/styles/**`, `src/ui/focus.ts`, `src/ui/components/**`, `src/ui/showcase.html`* |
| `app-shell` | `index.html`, `src/main.ts`, `src/app/**` (except contracts' signatures), `src/ui/screens/index.ts`, `src/ui/hub.ts`, `src/game/scenes/MenuScene.ts`, `src/game/gameConfig.ts`, `src/game/scenes/BootScene.ts` |
| `core-profile` | `src/core/profile/**`, `src/core/records/**`, `src/game/utils/storage.ts`, `src/runner25d/leaderboard.ts`, `src/core/**/*.test.ts`, `vitest.config.ts` |
| `i18n` | `src/core/i18n/**`, `src/locales/**` (main body; others append marked blocks), `src/game/ui/menuLanguage.ts` |
| `screens-hub` | `src/ui/screens/home.ts`, `src/ui/screens/play.ts`, `src/ui/screens/setup.ts` |
| `screens-meta` | `src/ui/screens/records.ts`, `src/ui/screens/profile.ts`, `src/ui/screens/settings.ts` |
| `screens-arsenal` | `src/ui/screens/arsenal.ts`, `src/ui/screens/arsenal/**`, `src/game/scenes/ShopScene.ts` |
| `phaser-theme` | `src/game/ui/theme.ts`, `src/game/ui/uiHelpers.ts`, `src/game/ui/HUD.ts`, `src/game/ui/TouchControls.ts`, `src/game/ui/NameModal.ts`, `src/game/ui/EditorModals.ts`, `src/game/config/GameConstants.ts` (COLORS only) |
| `runner25d-ui` | `src/runner25d/SubwayRunnerOverlay.ts`, `src/runner25d/index.ts`, `src/runner25d/types.ts` (UI-facing fields only) |
| `cleanup-landing` | `public/**`, `README.md`, `.github/**` (only if needed for Pages) |

Not owned in wave 1 (do NOT edit): `GameScene.ts`, `SlopeScene.ts`, `ArenaScene.ts`, `LobbyScene.ts`, `ResultScene.ts`, `EditorScene.ts`, `src/game/ai/**`, `src/runner25d/SubwayRunnerEngine.ts`, `models.ts`, `patterns.ts`. Wave 2 will split/restyle them.

## Working rules for every agent
1. Others edit files at the same time. When `npx tsc --noEmit` shows errors in files you don't own, ignore them; your files must be error-free.
2. Code only against the contracts above; if a contract is insufficient, write your need in the final report — don't change it.
3. Verify with `mise exec -- npx tsc --noEmit` and `mise exec -- npx eslint <your files>`.
4. Final report: files changed, what works, open issues, contract requests. Keep it short.
