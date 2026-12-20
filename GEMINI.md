---
description: Project rules for HIENG — Vietnamese-safe Claymorphism UI/UX (ui-ux-pro-max), monorepo conventions, and database safety.
---

# HIENG Project Rules

## 1. Vietnamese Typography Guardrail (Mandatory)
- Any Google Font used in this project **MUST** support the `vietnamese` subset (full diacritics: `ă, â, đ, ê, ô, ơ, ư` and stacked tone marks).
- **NEVER use `Fredoka`** (or any font without `vietnamese` in `.agents/skills/ui-ux-pro-max/data/google-fonts.csv`), even when suggested by `ui-ux-pro-max --design-system` or `typography.csv`.
- Before introducing any new font, verify its `Subsets` column contains `vietnamese` in `.agents/skills/ui-ux-pro-max/data/google-fonts.csv`.
- **Locked HIENG Font Pairing:**
  - Headings / Brand / Nav (`--font-heading`): **`Baloo 2`** (`500;600;700;800`) — rounded, playful Claymorphism display font with full Vietnamese support.
  - Body / UI (`--font-body`): **`Be Vietnam Pro`** (`400;500;600;700`) — native Vietnamese readability.
  - Approved Vietnamese-safe rounded alternatives if ever needed: `Nunito`, `Quicksand`.

## 2. UI/UX Design System (`ui-ux-pro-max`)
- Follow `.agents/skills/ui-ux-pro-max/SKILL.md` for all UI work, overriding any non-Vietnamese font recommendation with the locked pairing above.
- **Style:** Playful educational **Claymorphism** (light-mode first) — rounded `16–24px`, `3px` thick soft borders, inner + outer double shadows, vibrant pastel-mesh background (`#FDBCB4`, `#818CF8`, `#98FF98`, `#ADD8E6` over lavender base), smooth `200ms ease-out` transitions without layout shift.
- **Core Tokens:** Primary `#4F46E5`, Secondary `#818CF8`, Accent `#EA580C`, Foreground `#1E1B4B`, Card `#FFFFFF`, Border `#C7D2FE`, Ring `#4F46E5`.
- **Icons & Accessibility:** Vector SVG icons only (`@phosphor-icons/react`, never emojis as structural UI icons); text contrast ≥4.5:1; visible `:focus-visible` ring; `overflow-x: clip` (never `overflow-x: hidden` on `html/body` so `position: sticky` works); respect `prefers-reduced-motion`; `min-height: 44px` touch targets.

## 3. Monorepo & Database Safety
- Layout: `backend/` (Spring Boot), `frontend/` (React + Vite), root `.env` & `docker-compose.yml`, root `.agents/skills/` (`ponytail`, `ui-ux-pro-max`).
- `hieng_postgres` reuses the existing external Docker volume `vocabulary_pgdata`. Keep `spring.jpa.hibernate.ddl-auto=none` so Hibernate never alters or drops existing tables.
