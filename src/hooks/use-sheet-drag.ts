import { useRef, type PointerEvent, type RefObject } from "react";

const CLOSE_DISTANCE = 96;

/** Griff eines Bottom Sheets: nach unten ziehen schließt, kurzes Ziehen federt zurück. */
export function useSheetDrag(sheet: RefObject<HTMLElement | null>, onClose: () => void) {
  const startY = useRef<number | null>(null);

  const move = (offset: number | null) => {
    if (!sheet.current) return;
    sheet.current.style.transform = offset ? `translateY(${offset}px)` : "";
  };
  const distance = (event: PointerEvent) =>
    startY.current === null ? 0 : Math.max(0, event.clientY - startY.current);

  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      startY.current = event.clientY;
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: (event: PointerEvent) => {
      if (startY.current !== null) move(distance(event));
    },
    onPointerUp: (event: PointerEvent) => {
      const close = distance(event) > CLOSE_DISTANCE;
      startY.current = null;
      move(null);
      if (close) onClose();
    },
    onPointerCancel: () => {
      startY.current = null;
      move(null);
    },
  };
}
