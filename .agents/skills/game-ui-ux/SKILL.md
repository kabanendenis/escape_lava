---
name: game-ui-ux
description: Mandatory UI/UX rules for Escape Lava 4.0. Read before touching any menu, HUD, overlay, screen or in-game text.
---

# Escape Lava 4.0 — Game UI/UX skill

Design direction: **"Obsidian & Embers"** — dark, restrained, premium action game. Not a kids' app, not a SaaS dashboard.

## Visual rules
1. Use ONLY design tokens from `src/ui/tokens.css` (`var(--el-*)`). No hardcoded hex colors in DOM UI.
   In Phaser code use `src/game/ui/theme.ts` constants (mirror of the tokens).
2. One accent per screen: ember orange `--el-accent` is reserved for THE primary action and key highlights.
   Cyan `--el-info` = information/focus. Red `--el-danger` = danger only. Green `--el-success` = success only.
3. Fonts: display = "Barlow Condensed" 600/700 (headings, numbers, buttons, uppercase with letter-spacing .04em);
   body = "Inter" 400/500/600. Never Russo One, never Comic-style fonts.
4. Icons: SVG via `icon(name)` from `src/ui/dom.ts` (lucide). **No emoji as icons or decoration in UI text.**
5. Copy tone: short, calm, confident. No exclamation marks, no ALL-CAPS sentences (overline labels may be uppercase via CSS).
   Good: "New record · 1 024 m", "Caught by the lava", "Continue". Bad: "КРУТОЙ ЗАБЕГ!", "ПОГНАЛИ!".
6. Spacing on the 4/8 grid (`--el-space-*`). Radii `--el-radius-sm|md|lg` only.
7. Motion 120–320 ms with `--el-ease`. Respect `prefers-reduced-motion` and the in-game "reduce motion" setting.

## Interaction rules
1. Every screen is fully usable with keyboard AND gamepad: arrows/D-pad move focus, Enter/A confirms, Esc/B = back.
   Use `src/ui/focus.ts` (`FocusScope`). On screen open, focus goes to the primary action.
2. Every interactive element has 5 states: default, hover, focus-visible (2px `--el-focus` ring, 2px offset), active, disabled.
3. Exactly one primary button (`.el-btn--primary`) per screen/panel.
4. Max 3 steps from Home to gameplay (Home → Play → Mode/Setup → Start).
5. Pause and Results look the same in every mode.
6. All visible strings go through `t('key')` from `src/core/i18n`. Add keys to BOTH `src/locales/ru.ts` and `src/locales/en.ts`.
7. Contrast ≥ 4.5:1 for text; minimum text size 14px (12px only for `.el-caption`/`.el-overline`).
8. Layout must work at 1280×800, 1920×1080, 1024×768 and 844×390 (phone landscape). Use CSS grid/flex, clamp(), safe-area insets. No absolute pixel layouts in DOM UI.
9. HUD updates from events/state changes, not by rebuilding DOM every frame.

## Anti-patterns (reject in review)
- Emoji icons, rainbow palettes, glowing everything, multiple primary buttons.
- Mouse-only interactions, missing focus ring.
- Hardcoded strings, mixed RU/EN on one screen.
- New one-off CSS colors/sizes instead of tokens.
- Launching a game mode from anywhere except `launchMode()` in `src/app/launcher.ts`.
