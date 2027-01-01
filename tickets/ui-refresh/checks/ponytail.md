# Ponytail review: origin/main...9e9c9e6 -- web

No blockers. Minor only; both are optional.

- minor `web/src/screens/water-test-trend.tsx:34-58,66-92`: shrink: `TrendChart` takes `initial`/`onPick` only to read and write `picked`, which lives in the same module. Pass `tankId`; use `picked?.tankId === tankId ? picked.parameter : undefined` in the state initializer and set `picked = { tankId, parameter }` in `onChange`. Keep the component split and the forget-on-other-Tank effect.
- minor `web/src/screens/water-test-trend.tsx:83-92` (carried over from main): shrink: `parameterKeys.find((key) => tests[0]?.readings[key] !== undefined)` is written twice. Name it `const newest = ...` once and use it in the initializer and the fallback.

net: -10 lines possible.
