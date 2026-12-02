<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# OneView Project Development Guidelines

## 1. General Instructions
1. Follow the existing project architecture and coding conventions.
2. Read existing implementations before creating new ones.
3. Prefer simple, maintainable, and reusable solutions.
4. Avoid unnecessary dependencies.
5. Do not introduce breaking changes without explicit approval.
6. Do not duplicate existing functionality.
7. Do not modify unrelated files.
8. Prioritize readability and maintainability over clever implementations.

## 2. Technology Stack
1. Framework: Next.js (App Router)
2. Language: TypeScript
3. UI: React
4. Styling: Global CSS design tokens in `app/globals.css` with `[data-theme]` selectors (`blue`, `light`, `green`, `purple`).
5. Package manager: `npm` (follow `package-lock.json`).

## 3. Project Structure
1. Follow the existing folder structure (`app/`, `components/`, `lib/`, `supabase/`).
2. Keep components, utilities, and database/storage services in their designated directories.
3. Avoid placing all application logic inside `app/page.tsx`.
4. Keep shared components independent of individual pages.

## 4. TypeScript Guidelines
1. Use TypeScript for all application code.
2. Avoid using `any` where proper interfaces/types can be defined.
3. Define proper interfaces and types for component props.
4. Avoid unnecessary type assertions.
5. Use explicit return types where they improve readability.
6. Reuse existing types (e.g., `lib/triple-state.ts`, `lib/db.ts`) instead of creating duplicates.
7. Handle `null` and `undefined` values safely.

## 5. React Component Guidelines
1. Use functional components.
2. Follow PascalCase for component names.
3. Keep components focused on a single responsibility.
4. Extract reusable logic into custom hooks or helpers when appropriate.
5. Avoid unnecessarily large components, `useEffect` hooks, and state variables.
6. Use `useMemo` and `useCallback` only when beneficial.
7. Keep business logic separate from presentation where appropriate.

## 6. Server and Client Components
1. Prefer Server Components by default; add `'use client'` at the smallest appropriate component boundary.
2. Never expose sensitive environment variables (`SUPABASE_SERVICE_ROLE_KEY`, `BLOB_READ_WRITE_TOKEN`) to the browser.
3. Keep server-only logic (`lib/db.ts`, `lib/storage.ts`, `lib/watermark.ts`) separate from Client Components.

## 7. Routing and Navigation
1. Follow Next.js App Router conventions (`page.tsx`, `layout.tsx`, `route.ts`).
2. Use `Link` for internal navigation and `redirect`/`notFound` from `next/navigation` when appropriate.

## 8. API and Data Fetching
1. Handle API errors consistently and return appropriate HTTP status codes.
2. Validate incoming request data on the server (`app/api/*`).
3. Avoid unnecessary or duplicate network requests.
4. Never expose private API credentials or raw target URLs in masked proxy responses.
5. Do not call internal Route Handlers from Server Components when direct data access via `lib/db.ts` is possible.

## 9. Styling Guidelines
1. Follow the existing CSS custom property architecture in `app/globals.css`.
2. Use reusable design tokens (`--bg-app`, `--bg-surface`, `--accent-primary`, `--text-bright`, etc.) for colors, spacing, and typography.
3. Build responsive interfaces and support all 4 themes (`blue`, `light`, `green`, `purple`).
4. Avoid unnecessary inline styles and global CSS changes that unintentionally affect unrelated components.

## 10. Performance Guidelines
1. Avoid unnecessary client-side JavaScript and component re-renders.
2. Use dynamic imports for heavy server/client modules when appropriate.
3. Avoid duplicate data fetching and keep dependencies lightweight.

## 11. Security Guidelines
1. Never hardcode API keys, passwords, or secrets.
2. Use environment variables for sensitive configuration.
3. Validate and sanitize untrusted input (e.g., URLs, filenames, form fields).
4. Perform authorization and token/expiration/burn-link checks on the server—never trust client-side checks alone.
5. Never write uploaded user files to local disk; use `lib/storage.ts` (Vercel Blob or database-backed storage).

## 12. Accessibility Guidelines
1. Use semantic HTML elements.
2. Provide accessible labels for form controls and interactive elements.
3. Support keyboard navigation and maintain sufficient color contrast across all themes.
4. Use ARIA attributes only when necessary.

## 13. Error Handling
1. Handle errors explicitly; avoid silently swallowing exceptions.
2. Provide meaningful error messages and loading/empty/error states (e.g., skeleton loaders, toast notifications).
3. Log server-side errors without exposing internal stack traces or sensitive information to users.

## 14. Code Quality
1. Follow consistent naming conventions with descriptive variable and function names.
2. Remove unused imports, variables, and dead code.
3. Keep functions small and focused; avoid unnecessary abstractions.
4. Follow the existing ESLint configuration and do not suppress TypeScript/ESLint errors without justification.

## 15. Before Completing Any Task
1. Review all modified files and check for unintended changes.
2. Verify imports, dependencies, and TypeScript types.
3. Run `npm run build` and `npm run lint` to confirm zero errors.
4. Confirm that existing functionality remains intact and summarize the changes made.
