import { useLayoutEffect, useRef, type RefObject } from "react";

import { prefersReducedMotion, rowShifts } from "@/lib/motion";

// Beyond this a reorder is a page-long shuffle: measuring and moving it costs more
// than it explains.
const MAX_ROWS = 150;

/**
 * Slides rows to their new place when `order` changes (a sort). Put the ref on the
 * list and `data-flip-key` on each row. Filtering should keep the same `order`.
 */
export function useFlipRows<T extends HTMLElement>(order: string): RefObject<T | null> {
  const ref = useRef<T>(null);
  const tops = useRef<Map<string, number>>(new Map());
  const lastOrder = useRef(order);

  // Every render: the "before" of the next reorder is the last layout painted.
  useLayoutEffect(() => {
    const list = ref.current;
    if (!list) return;
    const rows = [...list.querySelectorAll<HTMLElement>("[data-flip-key]")];
    const origin = list.getBoundingClientRect().top;
    const now = new Map<string, number>();
    if (rows.length <= MAX_ROWS) {
      for (const row of rows) {
        // A row still sliding reports where it is drawn; its real place has no transform.
        const drawn = new DOMMatrixReadOnly(getComputedStyle(row).transform).m42;
        now.set(row.dataset.flipKey!, row.getBoundingClientRect().top - origin - drawn);
      }
    }
    if (lastOrder.current !== order && !prefersReducedMotion()) {
      const shifts = rowShifts(tops.current, now);
      for (const row of rows) {
        const shift = shifts.get(row.dataset.flipKey!);
        if (shift === undefined) continue;
        row.animate([{ transform: `translateY(${shift}px)` }, { transform: "none" }], {
          duration: 320,
          easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
        });
      }
    }
    lastOrder.current = order;
    tops.current = now;
  });

  return ref;
}
