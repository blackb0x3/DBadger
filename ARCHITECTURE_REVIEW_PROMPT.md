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

## Constraints

- **Read-only.** Do not modify any files. This is an analysis task only.
- Be specific — every finding must reference at least one concrete file and location.
- Do not flag stylistic nitpicks unless they indicate a real maintainability or correctness risk.
- Focus on actionable findings. If something is fine, don't mention it.
