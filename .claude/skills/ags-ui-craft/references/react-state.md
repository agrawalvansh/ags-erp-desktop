# React state and effects (less code, fewer bugs)

Contents: rules · examples in this app · limits

Sources: react.dev "You Might Not Need an Effect" and "Choosing the State Structure" (full text, high confidence). Application to the pages here is judgement; verify against the real file before refactoring.

## Rules
1. If a value can be computed from props or state, compute it during render. Do not copy it into state and sync it with an effect. Invoice example: keep the lines in one array and derive subtotal, charges and total on render.
2. Use `useMemo` only for a measured slow calculation.
3. To reset state when an identity changes (a different invoice), pass a `key` to the component instead of an effect that clears fields.
4. Logic caused by a user action goes in the event handler. An effect is for synchronising with something outside React (DOM, timer, subscription), not for reacting to your own state.
5. Avoid chains of effects that set state to trigger each other. Notify a parent from the handler that changed the state.
6. Minimal state: group values that change together; one `status` instead of `isSending` and `isSent`; store the selected **id** and look the object up; do not copy props into state (if you must, name it `initialX`); keep one source of truth and lift it up; flatten nested data into a map by id; use a `Set` for multi-select; copy, do not mutate.
7. Data fetched in an effect needs a cleanup flag against stale responses; prefer one shared hook.

## In this app
The money rule says the renderer never decides a stored total: derived totals on screen are previews of what the backend will compute. The list pages repeat search/sort/page/highlight state and the add-item form is copied four times: both are candidates for a shared hook or component (`ags-code-craft`). Known conventions to keep: `savedRef.current = true` immediately before `navigate()` in confirmed-delete flows; clear router state with `navigate(..., { replace: true, state: {} })`.

## Limits
Lint warns on 29 `react-hooks/exhaustive-deps` places that are known and intentional: do not "fix" them blindly (To-Do D7). React 19.2's `useEffectEvent` is the documented fix for the legitimate "run when X changes, but read the latest Y without re-running" cases behind many of them; use it when a case is taken up, with a test. `eslint-plugin-react-hooks` v7 (already in `package.json`) also ships compiler-derived rules worth enabling as errors-only in a lint change (judgement, not verified here).

**Pending state convention (pick one):** a `pending` status value from `useTransition`/`useActionState` where a transition fits, otherwise one `status` state plus a ref guard against a second submit in async handlers.
