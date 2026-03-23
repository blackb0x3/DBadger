## Overview

You are a **senior software architect** conducting a comprehensive architecture review of this codebase — a Tauri v2 desktop database workbench built with React, TypeScript, and Rust.

## Objective

Perform a thorough scan of the entire codebase and produce a detailed report identifying areas that require refactoring to improve overall application architecture, code quality, maintainability, and performance.

## Pre-Review: Gather Current Standards

Before analysing any code, use the tools available to you to retrieve **up-to-date** best-practice guidance for the technologies in this stack. Specifically:

1. **Tauri v2** — Use the context7 MCP (`resolve-library-id` then `query-docs`) and web search to retrieve the latest Tauri v2 recommended project structure, security best practices (CSP, permissions, capability scoping), IPC patterns, and state management guidance.
2. **React** — Retrieve current React best practices including component composition, hook rules and custom hook extraction, state management patterns, performance (memoisation, virtualisation), and error boundary usage.
3. **TypeScript** — Retrieve current TypeScript best practices including strict mode usage, discriminated unions, branded types, runtime validation (e.g. Zod), and avoiding `any`/`as` casts.
4. **Rust (for Tauri backends)** — Retrieve idiomatic Rust patterns for module organisation, error handling (`thiserror`/`anyhow`), and avoiding `unwrap()`/`unreachable!()` in production code.

Cite the sources you consulted when presenting findings so the recommendations are grounded in authoritative, current guidance.

## Review Scope

Scan every file in the project. For each area below, note specific file paths, line numbers, and code snippets where relevant.

### 1. Project Structure & Module Organisation
- Evaluate the folder/module layout against Tauri v2 and React conventions.
- Identify god modules or god components (files doing too much).
- Check for dead code, unused imports, and orphaned files.

### 2. React Component Architecture
- Identify components that violate the Single Responsibility Principle.
- Flag conditional hook calls or other Rules of Hooks violations.
- Assess state management: excessive `useState` in one component, prop drilling, missing context/reducer patterns.
- Look for opportunities to extract reusable custom hooks.
- Evaluate whether expensive renders are properly memoised.

### 3. TypeScript Quality
- Check `tsconfig.json` strictness settings.
- Flag uses of `any`, unsafe type assertions (`as`), and missing return types.
- Assess whether domain types are well-defined or ad-hoc.
- Check for runtime validation at system boundaries (IPC responses, user input).

### 4. Rust Backend Quality
- Assess module size and cohesion — flag files exceeding ~300 lines.
- Check error handling: uses of `unwrap()`, `expect()`, `unreachable!()`, and whether `Result` types are properly propagated.
- Evaluate Tauri command signatures and serialisation patterns.
- Look for SQL injection risks or unsafe string interpolation in queries.

### 5. Security
- Evaluate Content Security Policy configuration.
- Check Tauri capability/permission scoping (are commands over-exposed?).
- Flag any hardcoded secrets, credentials, or unsafe defaults.

### 6. Testing & Linting
- Assess test coverage and test infrastructure (or lack thereof).
- Check for linter/formatter configuration (ESLint, Prettier, Clippy).
- Note any suppressed warnings or lint ignores.

### 7. Performance
- Identify potential performance bottlenecks (large re-renders, unbounded data fetching, missing pagination/virtualisation).
- Assess whether async operations are handled correctly with proper cancellation and cleanup.

## Output Format

Structure your report as follows:

```
## Summary
A brief executive summary of overall architecture health (2-3 paragraphs).

## Findings

### [Category Name]

#### Finding [number]: [Short title]
- **Severity:** Critical | High | Medium | Low
- **Location:** `file/path.tsx:line` (or module-level)
- **Description:** What the problem is.
- **Standard violated:** Reference to the specific best practice or convention.
- **Recommendation:** Concrete suggestion for how to fix it.

## Recommended Refactoring Plan
A prioritised, phased plan grouping related fixes. Order by:
1. Correctness & security issues first
2. Architectural improvements second
3. Code quality and polish last

Each phase should be achievable in a single focused session.
```

## GitHub Issue Creation

After completing the written report, group the findings into sensible GitHub issues and create them against the DBadger repository using the GitHub CLI.

### Grouping guidelines

Use your own judgement to decide the right granularity. Consider:
- **One issue per theme** when findings are tightly related (e.g. all Rust `unwrap()` calls, all TypeScript `any` usages).
- **One umbrella issue** when findings are minor or closely intertwined and would be fixed in a single session.
- **Separate issues** when findings belong to different areas of the codebase, have different severities, or would be addressed by different contributors.

There is no fixed rule — the goal is issues that are independently actionable and clearly scoped.

Critically, the issues you create will be picked up and acted on autonomously by other agents that are provider-agnostic — they have no shared context with you and no knowledge of this review session. Each issue must therefore be fully self-contained: include all file paths, line numbers, code snippets, and reasoning an agent would need to understand and complete the work without referring back to this report or asking for clarification. Do not assume the acting agent has read any other issue you created.

### Looking up the CLI syntax

Before creating any issues, use the context7 MCP tool (`resolve-library-id` then `query-docs`) to retrieve up-to-date documentation on how to create GitHub issues with the `gh` CLI. Use this to confirm the correct flags and body formatting.

### Issue format

Each issue should contain:
- A concise title that describes the theme (e.g. `[Architecture] Eliminate unsafe unwrap() calls in Rust backend`).
- A body that lists the specific findings included, with file paths, line numbers, severities, and concrete recommendations copied from the report.
- Appropriate labels if they already exist in the repository (e.g. `bug`, `refactor`, `security`, `performance`). Do not create new labels.

### Prerequisites between issues

Before creating any issues, analyse the full set of findings and determine whether any issue must be completed before another can safely be started. Common causes of a prerequisite relationship:

- A tooling issue (e.g. enabling a linter) should precede a refactoring issue when the refactoring would produce new code that the tooling is meant to govern — otherwise the new code will be written outside that governance and need a follow-up cleanup.
- A type or schema improvement should precede a component refactor when the refactor will introduce new code that directly consumes the improved types.
- A shared abstraction should precede the features that depend on it.

For every issue that has a prerequisite, add a clearly visible callout at the very top of the issue body — before any other content — in this format:

```
> **Prerequisite:** Complete #N first. [One sentence explaining why the ordering matters.]
```

If an issue has no prerequisites, no callout is needed.

### Constraints

- Use the `gh issue create` command (or equivalent) to submit each issue.
- Do not create duplicate issues — check existing open issues first with `gh issue list` before creating.
- Report the URL of each created issue at the end of your response.

## Constraints

- **Read-only for source code.** Do not modify any source files. This is an analysis and issue-filing task only.
- Be specific — every finding must reference at least one concrete file and location.
- Do not flag stylistic nitpicks unless they indicate a real maintainability or correctness risk.
- Focus on actionable findings. If something is fine, don't mention it.
