import { useCallback, useEffect, useRef, useState } from 'react';

/** Selectable items carry this attribute with their id. */
export const MARQUEE_ITEM_ATTR = 'data-marquee-id';

/** Pointer travel (px) before a press on empty space becomes a box drag rather than a click. */
const DRAG_THRESHOLD = 5;
/** Distance (px) from an edge where dragging scrolls the board / page. */
const EDGE = 48;
const MAX_SCROLL_STEP = 18;

/** Presses on these never start a box: they have their own job. */
const IGNORE_SELECTOR = `[${MARQUEE_ITEM_ATTR}], button, a, input, select, textarea, label, [role="button"], [contenteditable="true"]`;

type Pt = { x: number; y: number };

export type MarqueeRect = { left: number; top: number; width: number; height: number };

interface Options {
  /** Horizontally scrolling element that holds the items. */
  containerRef: React.RefObject<HTMLElement>;
  /** Current selection, read when a drag starts (for additive drags). */
  selectedIds: Set<string>;
  onChange: (ids: Set<string>) => void;
  enabled?: boolean;
}

/**
 * Click-and-drag box selection (rubber band) over items marked with
 * `data-marquee-id`. Points are kept in "content" coordinates (viewport +
 * container scrollLeft + page scrollY), so the box stays anchored while the
 * board or the page auto-scrolls under the pointer.
 *
 * - Press on empty space and drag: select every item the box touches.
 * - Shift / Cmd / Ctrl while starting: add to the current selection.
 * - Plain click on empty space (no drag): clear the selection.
 * - Mouse and pen only, so touch keeps scrolling the board.
 */
export function useMarqueeSelection({ containerRef, selectedIds, onChange, enabled = true }: Options) {
  const [rect, setRect] = useState<MarqueeRect | null>(null);
  const state = useRef<{
    start: Pt;
    pointer: Pt;
    active: boolean;
    base: Set<string>;
    raf: number | null;
  } | null>(null);
  const selectedRef = useRef(selectedIds);
  selectedRef.current = selectedIds;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const toContent = useCallback(
    (p: Pt): Pt => ({
      x: p.x + (containerRef.current?.scrollLeft ?? 0),
      y: p.y + window.scrollY,
    }),
    [containerRef],
  );

  const update = useCallback(() => {
    const s = state.current;
    const container = containerRef.current;
    if (!s || !container) return;
    const end = toContent(s.pointer);
    const sx = container.scrollLeft;
    const sy = window.scrollY;
    const left = Math.min(s.start.x, end.x);
    const top = Math.min(s.start.y, end.y);
    const right = Math.max(s.start.x, end.x);
    const bottom = Math.max(s.start.y, end.y);
    setRect({ left: left - sx, top: top - sy, width: right - left, height: bottom - top });

    const next = new Set(s.base);
    container.querySelectorAll<HTMLElement>(`[${MARQUEE_ITEM_ATTR}]`).forEach((el) => {
      const id = el.getAttribute(MARQUEE_ITEM_ATTR);
      if (!id) return;
      const r = el.getBoundingClientRect();
      const l = r.left + sx;
      const t = r.top + sy;
      if (l < right && l + r.width > left && t < bottom && t + r.height > top) next.add(id);
    });
    const prev = selectedRef.current;
    if (next.size !== prev.size || Array.from(next).some((id) => !prev.has(id))) onChangeRef.current(next);
  }, [containerRef, toContent]);

  // Auto-scroll while the pointer sits near the board's side edges or the window's top/bottom.
  const tick = useCallback(() => {
    const s = state.current;
    const container = containerRef.current;
    if (!s || !s.active || !container) return;
    const box = container.getBoundingClientRect();
    const step = (dist: number) => Math.ceil(((EDGE - Math.max(0, dist)) / EDGE) * MAX_SCROLL_STEP);
    let moved = false;
    if (s.pointer.x < box.left + EDGE && container.scrollLeft > 0) {
      container.scrollLeft -= step(s.pointer.x - box.left);
      moved = true;
    } else if (s.pointer.x > box.right - EDGE) {
      const before = container.scrollLeft;
      container.scrollLeft += step(box.right - s.pointer.x);
      moved = container.scrollLeft !== before || moved;
    }
    if (s.pointer.y < EDGE && window.scrollY > 0) {
      window.scrollBy(0, -step(s.pointer.y));
      moved = true;
    } else if (s.pointer.y > window.innerHeight - EDGE) {
      const before = window.scrollY;
      window.scrollBy(0, step(window.innerHeight - s.pointer.y));
      moved = window.scrollY !== before || moved;
    }
    if (moved) update();
    s.raf = window.requestAnimationFrame(tick);
  }, [containerRef, update]);

  const finish = useCallback(() => {
    const s = state.current;
    if (s?.raf != null) window.cancelAnimationFrame(s.raf);
    state.current = null;
    setRect(null);
    document.body.style.userSelect = '';
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !enabled) return;

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 || e.pointerType === 'touch') return;
      const target = e.target as HTMLElement | null;
      if (!target || target.closest(IGNORE_SELECTOR)) return;
      const additive = e.shiftKey || e.metaKey || e.ctrlKey;
      const pointer = { x: e.clientX, y: e.clientY };
      state.current = {
        start: toContent(pointer),
        pointer,
        active: false,
        base: additive ? new Set(selectedRef.current) : new Set(),
        raf: null,
      };
    };

    const onMove = (e: PointerEvent) => {
      const s = state.current;
      if (!s) return;
      s.pointer = { x: e.clientX, y: e.clientY };
      if (!s.active) {
        const now = toContent(s.pointer);
        if (Math.hypot(now.x - s.start.x, now.y - s.start.y) < DRAG_THRESHOLD) return;
        s.active = true;
        document.body.style.userSelect = 'none';
        window.getSelection()?.removeAllRanges();
        s.raf = window.requestAnimationFrame(tick);
      }
      e.preventDefault();
      update();
    };

    const onUp = () => {
      const s = state.current;
      if (!s) return;
      // A plain click on empty space clears the selection, like a desktop file view.
      if (!s.active && s.base.size === 0 && selectedRef.current.size > 0) onChangeRef.current(new Set());
      finish();
    };

    const onScroll = () => {
      if (state.current?.active) update();
    };

    container.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', finish);
    container.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      container.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', finish);
      container.removeEventListener('scroll', onScroll);
      finish();
    };
  }, [containerRef, enabled, finish, tick, toContent, update]);

  return { rect, dragging: rect != null };
}
