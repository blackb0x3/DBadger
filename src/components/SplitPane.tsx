import { type CSSProperties, type ReactNode, useRef, useState } from "react";
import { useEffectEvent } from "react";

interface SplitPaneProps {
  direction: "horizontal" | "vertical";
  defaultRatio?: number;
  minPrimary?: number;
  minSecondary?: number;
  children: [ReactNode, ReactNode];
}

export function SplitPane({
  direction,
  defaultRatio = 0.3,
  minPrimary = 220,
  minSecondary = 220,
  children,
}: SplitPaneProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [ratio, setRatio] = useState(defaultRatio);

  const handlePointerMove = useEffectEvent((event: PointerEvent) => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    const rect = container.getBoundingClientRect();
    const totalSize = direction === "horizontal" ? rect.width : rect.height;
    const pointerOffset =
      direction === "horizontal" ? event.clientX - rect.left : event.clientY - rect.top;

    const clamped = Math.min(
      Math.max(pointerOffset, minPrimary),
      totalSize - minSecondary,
    );

    setRatio(clamped / totalSize);
  });

  function beginDrag(pointerId: number) {
    const handlePointerUp = () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp, { once: true });

    const activeElement = document.activeElement as HTMLElement | null;
    activeElement?.blur();
    containerRef.current?.setPointerCapture?.(pointerId);
  }

  const primaryTemplate = `${Math.round(ratio * 1000) / 10}%`;
  const style: CSSProperties =
    direction === "horizontal"
      ? { gridTemplateColumns: `${primaryTemplate} 8px minmax(0, 1fr)` }
      : { gridTemplateRows: `${primaryTemplate} 8px minmax(0, 1fr)` };

  return (
    <div
      ref={containerRef}
      className={`grid h-full w-full ${direction === "horizontal" ? "grid-rows-1" : "grid-cols-1"}`}
      style={style}
    >
      <div className="min-h-0 min-w-0 overflow-hidden">{children[0]}</div>
      <button
        type="button"
        aria-label="Resize pane"
        className={`group relative bg-slate-950/50 transition-colors hover:bg-amber-400/20 ${
          direction === "horizontal" ? "cursor-col-resize" : "cursor-row-resize"
        }`}
        onPointerDown={(event) => beginDrag(event.pointerId)}
      >
        <span
          className={`absolute bg-amber-300/70 transition-colors group-hover:bg-amber-200 ${
            direction === "horizontal"
              ? "left-1/2 top-1/2 h-16 w-px -translate-x-1/2 -translate-y-1/2"
              : "left-1/2 top-1/2 h-px w-16 -translate-x-1/2 -translate-y-1/2"
          }`}
        />
      </button>
      <div className="min-h-0 min-w-0 overflow-hidden">{children[1]}</div>
    </div>
  );
}
