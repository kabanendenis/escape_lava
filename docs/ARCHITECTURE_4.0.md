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

## Erik addendum (2026-12-16) — binding additions to 4.0

Source: Erik's own words after 3.3/3.4. These override earlier smaller scopes where they conflict.

### 1. Realism, still 2.5D
- Keep the Three.js 2.5D runner (`run25d` / `race25d`) as the "3D" mode; do NOT flatten it to pure 2D and do NOT start a full-3D rewrite.
- Realism pass on the runner: directional shadows, depth fog, lava emissive glow with flickering point light, material roughness/colour variation on track and obstacles, landing dust, camera FOV kick at speed and shake on hits. Cap pixel ratio and shadow map (1024) so it stays smooth on a school laptop.
- 2D Phaser modes keep the Obsidian & Embers restyle; "realism" there means lighting/particles/shadow polish, not new art from boxes.

### 2. Bots must not be dumb (raise the floor, keep it fair)
Erik: even Legends felt too easy to beat. Uplift `BOT_RANK_META` / `BotTactics.ts` (wave 2 owner) roughly:
- L1: reaction 420→300 ms, speedMult 0.86→0.92. Still beatable, but never runs into lava, rarely whiffs point-blank.
- L2: 290→220 ms, 0.94→1.00. Reliable ladders and platform goals.
- L3: 200→150 ms, 1.00→1.06. Predictive aim, waits out i-frames, second-hit combos.
- L4: 130→95 ms, 1.12→1.15. Kite / edge-guard / dodge-leap executed reliably, picks low-HP target.
- L5: 75→55 ms, 1.20→1.25 max. Team focus and flanking from the start, stomp combos, anti-camp pressure.
- Slope bots: raise each rank's speed profile so a win is earned; draft and jump timing stay.
Fairness law: bots win by decisions, not by inflated damage/HP. Player outplay must still work.

### 3. Skins and decorations (coins only, no ads, no real money)
- Existing 6 skins keep their prices. Add a premium named tier for 3000–5000 coins (long-term goals, rewards already pay 45–3000):
  «Баслава»/Basslava (3000), «Базальтовый страж» (3000), «Лавовый серфер» (3500), «Обсидиановый монарх» (4000), «Хранитель кратера» (4500), «Феникс кратера» (5000), «Чемпион бездны» (5000).
- New `DecorationsConfig`: equipable cosmetic overlays on the player/runner (hats, trails, garlands). Seasonal sets appear in the shop in their season and stay owned forever: Winter/New Year (garland, snow trail), Halloween, Summer. Evergreen starter decor included. Prices 800–3000 coins.
- New skins/decorations: names and descriptions via i18n keys (`skin.<id>.title|desc`, `decor.<id>.title|desc`) in BOTH locales. Legacy `nameRu` stays as fallback only.
- **No ads, no rewarded-ad buttons, no real-money purchases, no external downloads.** Everything is bought with in-game coins, exactly as Erik asked ("рекламу пока не добавляем — нет денег на рекламу").

### 4. Languages: RU/EN must switch fully (this was a real bug)
Root cause found: legacy `src/game/ui/menuLanguage.ts` has an EMPTY ru dictionary and a partial en one, so switching to English silently fell back to Russian mid-screen.
- 4.0 law: every visible string via `t()`; `ru.ts` and `en.ts` key sets must be identical. Add an automated parity test (`src/core/**/*.test.ts`, vitest) that fails on any missing key in either locale.
- Audit legacy scenes rewritten in wave 2 (Lobby/Result/HUD) for hardcoded RU strings left behind.
- Scope for 4.0: RU + EN at 100% parity. Finnish/other languages are a post-4.0 backlog item, not a half-finished third locale.

### 5. Branding law
- The game is **Escape Lava** only. No "skibidi" name, skins, decorations, menu text or modes anywhere. (Checked 2026-12-16: no matches in `src/` — keep it that way.)
- One downloadable/home-grown build: GitHub Pages. No downloads sections.
