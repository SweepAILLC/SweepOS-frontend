import { useEffect, useRef } from 'react';

/** Selectable items carry this attribute with their id. */
export const MARQUEE_ITEM_ATTR = 'data-marquee-id';

/** Pointer travel (px) before a press on empty space becomes a box drag rather than a click. */
const DRAG_THRESHOLD = 5;
/** Distance (px) from an edge where dragging scrolls the board / page. */
const EDGE = 48;
const MAX_SCROLL_STEP = 18;

/** Presses on these never start a box: they have their own job. */
const IGNORE_SELECTOR = `[${MARQUEE_ITEM_ATTR}], button, a, input, select, textarea, label, [role="button"], [contenteditable="true"]`;

const BOX_CLASS = 'pointer-events-none fixed z-[55] rounded-sm border border-primary-500 bg-primary-500/15';
/** Live highlight on cards the box touches (before the selection is committed). */
const PREVIEW_OUTLINE = '2px solid rgb(59 130 246 / 0.9)';

type Pt = { x: number; y: number };
type Item = { id: string; el: HTMLElement; l: number; t: number; r: number; b: number };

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
 * `data-marquee-id`.
 *
 * Performance: a drag never re-renders React. The box is a plain DOM node
 * moved by style, item positions are measured once when the drag starts
 * (in content coordinates, so scrolling doesn't invalidate them), hit-testing
 * runs at most once per animation frame, and the live highlight is an
 * outline set directly on each card. The selection is committed to React
 * once, on release.
 *
 * - Press on empty space and drag: select every item the box touches.
 * - Shift / Cmd / Ctrl while starting: add to the current selection.
 * - Plain click on empty space (no drag): clear the selection.
 * - Mouse and pen only, so touch keeps scrolling the board.
 */
export function useMarqueeSelection({ containerRef, selectedIds, onChange, enabled = true }: Options) {
  const selectedRef = useRef(selectedIds);
  selectedRef.current = selectedIds;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !enabled) return;

    let drag: {
      start: Pt; // content coords
      pointer: Pt; // viewport coords
      active: boolean;
      base: Set<string>;
      items: Item[];
      hits: Set<string>;
      box: HTMLDivElement | null;
      raf: number | null;
      dirty: boolean;
    } | null = null;

    const scrollX = () => container.scrollLeft;
    const toContent = (p: Pt): Pt => ({ x: p.x + scrollX(), y: p.y + window.scrollY });

    const measure = (): Item[] => {
      const sx = scrollX();
      const sy = window.scrollY;
      const out: Item[] = [];
      container.querySelectorAll<HTMLElement>(`[${MARQUEE_ITEM_ATTR}]`).forEach((el) => {
        const id = el.getAttribute(MARQUEE_ITEM_ATTR);
        if (!id) return;
        const r = el.getBoundingClientRect();
        out.push({ id, el, l: r.left + sx, t: r.top + sy, r: r.right + sx, b: r.bottom + sy });
      });
      return out;
    };

    const setPreview = (item: Item, on: boolean) => {
      item.el.style.outline = on ? PREVIEW_OUTLINE : '';
      item.el.style.outlineOffset = on ? '2px' : '';
      item.el.style.borderRadius = on ? '0.75rem' : '';
    };

    // One hit-test + box move per frame, whatever the pointer event rate.
    const render = () => {
      if (!drag || !drag.box) return;
      const end = toContent(drag.pointer);
      const left = Math.min(drag.start.x, end.x);
      const top = Math.min(drag.start.y, end.y);
      const right = Math.max(drag.start.x, end.x);
      const bottom = Math.max(drag.start.y, end.y);
      const s = drag.box.style;
      s.transform = `translate(${left - scrollX()}px, ${top - window.scrollY}px)`;
      s.width = `${right - left}px`;
      s.height = `${bottom - top}px`;
      for (const it of drag.items) {
        const hit = it.l < right && it.r > left && it.t < bottom && it.b > top;
        if (hit !== drag.hits.has(it.id)) {
          if (hit) drag.hits.add(it.id);
          else drag.hits.delete(it.id);
          if (!drag.base.has(it.id)) setPreview(it, hit);
        }
      }
    };

    const autoScroll = (): boolean => {
      if (!drag) return false;
      const box = container.getBoundingClientRect();
      const p = drag.pointer;
      const step = (dist: number) => Math.ceil(((EDGE - Math.max(0, dist)) / EDGE) * MAX_SCROLL_STEP);
      let moved = false;
      if (p.x < box.left + EDGE && container.scrollLeft > 0) {
        container.scrollLeft -= step(p.x - box.left);
        moved = true;
      } else if (p.x > box.right - EDGE && container.scrollLeft + container.clientWidth < container.scrollWidth) {
        container.scrollLeft += step(box.right - p.x);
        moved = true;
      }
      if (p.y < EDGE && window.scrollY > 0) {
        window.scrollBy(0, -step(p.y));
        moved = true;
      } else if (p.y > window.innerHeight - EDGE) {
        const before = window.scrollY;
        window.scrollBy(0, step(window.innerHeight - p.y));
        moved = moved || window.scrollY !== before;
      }
      return moved;
    };

    const frame = () => {
      if (!drag || !drag.active) return;
      const scrolled = autoScroll();
      if (drag.dirty || scrolled) {
        drag.dirty = false;
        render();
      }
      drag.raf = window.requestAnimationFrame(frame);
    };

    const cleanup = () => {
      if (!drag) return;
      if (drag.raf != null) window.cancelAnimationFrame(drag.raf);
      for (const it of drag.items) if (drag.hits.has(it.id) && !drag.base.has(it.id)) setPreview(it, false);
      drag.box?.remove();
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      container.style.scrollBehavior = '';
      drag = null;
    };

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 || e.pointerType === 'touch') return;
      const target = e.target as HTMLElement | null;
      if (!target || target.closest(IGNORE_SELECTOR)) return;
      const additive = e.shiftKey || e.metaKey || e.ctrlKey;
      const pointer = { x: e.clientX, y: e.clientY };
      drag = {
        start: toContent(pointer),
        pointer,
        active: false,
        base: additive ? new Set(selectedRef.current) : new Set(),
        items: [],
        hits: new Set(),
        box: null,
        raf: null,
        dirty: false,
      };
    };

    const onMove = (e: PointerEvent) => {
      if (!drag) return;
      drag.pointer = { x: e.clientX, y: e.clientY };
      if (!drag.active) {
        const now = toContent(drag.pointer);
        if (Math.hypot(now.x - drag.start.x, now.y - drag.start.y) < DRAG_THRESHOLD) return;
        drag.active = true;
        drag.items = measure();
        const box = document.createElement('div');
        box.className = BOX_CLASS;
        box.setAttribute('aria-hidden', 'true');
        box.style.left = '0px';
        box.style.top = '0px';
        box.style.willChange = 'transform, width, height';
        document.body.appendChild(box);
        drag.box = box;
        document.body.style.userSelect = 'none';
        document.body.style.cursor = 'crosshair';
        // Smooth scrolling would animate each auto-scroll step and fight the next one.
        container.style.scrollBehavior = 'auto';
        window.getSelection()?.removeAllRanges();
        drag.raf = window.requestAnimationFrame(frame);
      }
      e.preventDefault();
      drag.dirty = true;
    };

    const onUp = () => {
      if (!drag) return;
      if (drag.active) {
        render();
        const next = new Set(drag.base);
        drag.hits.forEach((id) => next.add(id));
        cleanup();
        onChangeRef.current(next);
        return;
      }
      // A plain click on empty space clears the selection, like a desktop file view.
      const clear = drag.base.size === 0 && selectedRef.current.size > 0;
      cleanup();
      if (clear) onChangeRef.current(new Set());
    };

    container.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', cleanup);
    return () => {
      container.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', cleanup);
      cleanup();
    };
  }, [containerRef, enabled]);
}
