# UI performance rules

How to keep scrolling, dragging and typing smooth in the dashboard. Each rule comes from a
measured fix (December 2026, local dev, Chrome at 4x CPU throttle on an M2 Pro). Measure
before and after any change you make for speed; see "How to measure" below.

## 1. A small state change must not re-render a big list

Opening one drawer or ticking one checkbox re-rendered all ~150 pipeline cards (660-1080 ms to
next paint). `React.memo` on the row is not enough by itself:

- **Stable callbacks.** Never pass an inline arrow (`onClick={() => open(client)}`) or a
  function declared in the render body to a memoized row. Use `useStableCallback`
  (`lib/useStableCallback.ts`) and let the row pass its own id/object back:
  `onClick={openClient}` with `onClick(client)` inside the row.
- **Stable arrays and objects.** Build derived lists once with `useMemo` (all columns in one
  pass, not `filter` + `sort` per column per render). Hoist constant config objects
  (`autoScroll={{...}}`) to module scope.
- **Context escapes memo.** A component that reads a context re-renders whenever the context
  value changes, whatever its props. dnd-kit's `DndContext` value changes on every board
  render, so every `useSortable` card re-rendered. Keep context hooks in a thin wrapper and
  put the expensive content in a separate memoized child (`ClientCardBody`).
- **No logging in render.** `console.log` per render per row is real cost in a list.

Find the cause before fixing it: count renders and record which props changed (a temporary
`memo(Component, (a, b) => ...)` comparator that logs differing keys).

## 2. Continuous interactions bypass React

For anything that updates on every pointer move or scroll frame (box selection, drag
previews, resize handles):

- Move the visual (box, outline, ghost) by writing `style.transform` on a DOM node, not by
  setting React state.
- Measure element rects once when the gesture starts, in content coordinates (viewport +
  scroll offset), not on every move.
- Coalesce work to one `requestAnimationFrame` per frame.
- Commit the result to React once, when the gesture ends.

`lib/useMarqueeSelection.ts` is the reference. Before: 34 ms median / 133 ms p95 frames
during a drag. After: same as idle.

## 3. Typing must never wait on a list

When an input filters a large view, filter on `useDeferredValue(query)`. The input paints
each keystroke at once and React re-renders the list in the background, interruptible by
the next keystroke (`ClientKanbanBoard` search).

## 4. Paint: blur and big shadows are the expensive part

- `backdrop-filter` is the costliest common effect while scrolling, and blurring an
  already-blurred surface is pure cost. Glass cards nested in another glass surface skip
  their blur (`styles/globals.css`); this halved pipeline scroll frame times. If removing a
  blur shifts the look, match it with a background color and verify with a pixel diff of
  before/after screenshots in light and dark mode.
- Large-radius `box-shadow` (`.neon-glow`) is the next biggest paint cost on long lists. Use
  it on a few elements, not on every row of a long list.
- Animate only `transform` and `opacity`. Animating `filter`, `width`/`height`, `top`/`left`
  or `box-shadow` repaints every frame. Prefer `transition-colors` / `transition-transform`
  to `transition-all`.
- Every looping animation needs a `prefers-reduced-motion` opt-out.

## How to measure

In a Playwright or Chrome DevTools session against local dev:

- **Frame times:** record `requestAnimationFrame` deltas while scrolling (wheel events) or
  dragging; report median, p95 and frames over 33 ms. Apply a 4x CPU throttle
  (`Emulation.setCPUThrottlingRate`) so differences show on a fast machine.
- **Interaction latency:** time from the event to the next paint
  (`requestAnimationFrame` then `setTimeout`), or the Event Timing API (`PerformanceObserver`
  with `type: 'event'`, the measurement behind INP). Aim under 200 ms at 4x throttle.
- **A/B a CSS cost:** inject a style tag that disables the effect and compare frame times
  over several alternating runs. Single runs are noisy.
- Dev builds of React are slower than production; compare before/after in the same mode.
