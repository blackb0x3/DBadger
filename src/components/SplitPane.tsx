import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";
import { useEffectEvent } from "react";

interface SplitPaneProps {
  direction: "horizontal" | "vertical";
  defaultRatio?: number;
  minPrimary?: number;
  minSecondary?: number;
  onRatioCommit?: (ratio: number) => void;
  children: [ReactNode, ReactNode];
}

export function clampPaneRatio(
  pointerOffset: number,
  totalSize: number,
  minPrimary: number,
  minSecondary: number,
) {
  const minOffset = minPrimary;
  const maxOffset = Math.max(minPrimary, totalSize - minSecondary);
  const clampedOffset = Math.min(Math.max(pointerOffset, minOffset), maxOffset);

  return clampedOffset / totalSize;
}

export function SplitPane({
  direction,
  defaultRatio = 0.3,
  minPrimary = 220,
  minSecondary = 220,
  onRatioCommit,
  children,
}: SplitPaneProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [ratio, setRatio] = useState(defaultRatio);
  const dividerSize = direction === "vertical" ? 4 : 6;
  const ratioRef = useRef(ratio);

  useEffect(() => {
    setRatio(defaultRatio);
  }, [defaultRatio]);

  useEffect(() => {
    ratioRef.current = ratio;
  }, [ratio]);

  const handlePointerMove = useEffectEvent((event: PointerEvent) => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    const rect = container.getBoundingClientRect();
    const totalSize = direction === "horizontal" ? rect.width : rect.height;
    const pointerOffset =
      direction === "horizontal" ? event.clientX - rect.left : event.clientY - rect.top;

    setRatio(clampPaneRatio(pointerOffset, totalSize, minPrimary, minSecondary));
  });

  function beginDrag(pointerId: number) {
    const handlePointerUp = () => {
      window.removeEventListener("pointermove", handlePointerMove); // eslint-disable-line react-hooks/rules-of-hooks -- useEffectEvent is stable
      window.removeEventListener("pointerup", handlePointerUp);
      onRatioCommit?.(ratioRef.current);
    };

    window.addEventListener("pointermove", handlePointerMove); // eslint-disable-line react-hooks/rules-of-hooks -- useEffectEvent is stable
    window.addEventListener("pointerup", handlePointerUp, { once: true });

    const activeElement = document.activeElement as HTMLElement | null;
    activeElement?.blur();
    containerRef.current?.setPointerCapture?.(pointerId);
  }

  const primaryTemplate = `${Math.round(ratio * 1000) / 10}%`;
  const primaryTrack = `clamp(${minPrimary}px, ${primaryTemplate}, calc(100% - ${minSecondary + dividerSize}px))`;
  const style: CSSProperties =
    direction === "horizontal"
      ? {
          gridTemplateColumns: `${primaryTrack} ${dividerSize}px minmax(${minSecondary}px, 1fr)`,
        }
      : {
          gridTemplateRows: `${primaryTrack} ${dividerSize}px minmax(${minSecondary}px, 1fr)`,
        };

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
        className={`group relative border-0 bg-slate-900/95 transition-colors hover:bg-slate-800 ${
          direction === "horizontal" ? "cursor-col-resize" : "cursor-row-resize"
        }`}
        onPointerDown={(event) => beginDrag(event.pointerId)}
      >
        <span
          className={`absolute rounded-full bg-slate-700 transition-colors group-hover:bg-amber-300 ${
            direction === "horizontal"
              ? "left-1/2 top-1/2 h-16 w-px -translate-x-1/2 -translate-y-1/2"
              : "left-1/2 top-1/2 h-px w-20 -translate-x-1/2 -translate-y-1/2"
          }`}
        />
      </button>
      <div className="min-h-0 min-w-0 overflow-hidden">{children[1]}</div>
    </div>
  );
}
