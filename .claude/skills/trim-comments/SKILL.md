---
name: trim-comments
description: Remove source comments and enforce the repository policy in AGENTS.md.
argument-hint: "[paths... | --diff]"
---

# Remove comments

Follow the root AGENTS.md. Keep only essential contributor instructions there. Remove source comments, including explanations, historical decisions and benchmarks. Preserve executable directives and literal data. Run `make lint-comments` and the affected stack's checks.
