# Feature: Color Themes

**Act**: [2](../acts/act2-ready-for-friends.md)
**ID**: `color-themes`
**Status**: Steam (default) and Blockbuster themes implemented (2026-12-27)
**Priority**: Medium

## Goal

The store and the menus share one palette. Steam's colors are the default; the Blockbuster look is
an alternate, chosen in Settings → Application → Color Theme and applied without a reload.

## How it works

- `client/src/ui/tokens.css` holds both palettes: `:root` is Steam,
  `:root[data-theme='blockbuster']` overrides it. 3D code reads the same values through
  `ColorTokens.ts`.
- Each owner of a themed surface handles the setting change itself: the pooled store materials
  (`themePaint.ts`, including a redraw of the carpet print), the shelf signs and the neon title sign.

## Acceptance Criteria

- Menus, store surfaces and signs change together, live, and the choice survives a reload
- A new store surface takes its color from a token, not a literal

## Notes / Open Questions

- Keep their own colors: warning/reset buttons, success/error status colors, binder leather.
