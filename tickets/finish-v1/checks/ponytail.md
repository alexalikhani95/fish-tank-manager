# Ponytail review: finish-v1 (`git diff origin/main...HEAD`)

Over-engineering only. No blockers. No unneeded dependencies (both `@aws-sdk` packages are used) and no dead code found.

- `web/tests/browser/tank-edit.spec.ts:91`, `:243`, `:358`, `web/tests/browser/photo.spec.ts:115`, `web/tests/browser/settings.spec.ts:90`: shrink: the same `scrollWidth <= innerWidth` check written five ways (`fits`, `fitsPhone`, inline). One `fits(page)` in `web/tests/browser/helpers.ts`; the assertions stay. ~15 lines.
- `web/src/screens/tank-detail.tsx:39-53`: shrink: three identical status paragraphs. One `map` over `[saved && "Water change saved.", state?.waterTestSaved && "Water test saved.", state?.tankSaved && "Tank saved."].filter(Boolean)`. ~7 lines.
- `web/src/screens/tank-detail.tsx:65-76`: shrink: identical Brand and Model blocks. One `map` over `[["Brand", tank.data.brand], ["Model", tank.data.model]]`. ~4 lines.
- `web/src/screens/tank-detail.tsx:30`, `log-water-change.tsx:43`, `log-water-test.tsx:51` (also `alreadyGone` in `web/src/components/delete-dialog.tsx:7`): shrink: the same "is a 404" test, repeated. One `isGone(error)` next to `ApiError` in `web/src/session.ts`. ~3 lines.
- `docs/design/hld.md:55-56`, `:72`: delete: repeats the confirm, key and cascade-order rules and reasons in `docs/design/lld.md:125-133` ("One home per fact"). Keep the flow steps and link to lld. 0 lines, ~3 sentences.
- `PLAN.md:47`: delete: Photo bullet restates the pipeline, routes and limits held in `lld.md`. Keep "Photo, per `lld.md` → Photo pipeline", the spec link and the pending phone check. 0 lines, ~2 sentences.

net: -29 lines possible.
