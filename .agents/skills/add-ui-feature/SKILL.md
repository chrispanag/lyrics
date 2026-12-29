---
name: add-ui-feature
description: Build a Songfolio screen or component with localized copy, mock states and accessibility checks.
---

1. Read web/AGENTS.md and web/src/AGENTS.md. Find the closest screen in
   web/src/routes and its stories. Keep the route entry thin and use the
   existing navigation helpers for links and redirects.
2. Add both language variants in web/src/i18n. Check phone layout, keyboard
   focus, dark theme and long Greek strings. Review offline asset versioning
   when changing the reader.
3. Use TestProviders and MSW for the relevant guest and signed-in states.
   Cover loading, empty and failed requests where applicable. Wait for loaded
   content in the story play function so accessibility runs on the real screen.
4. Inspect the story with make demo. Run the focused Vitest file and story
   commands in web/src/AGENTS.md, then make check-web.
