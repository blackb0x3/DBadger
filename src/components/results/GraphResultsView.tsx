import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type WheelEvent as ReactWheelEvent,
} from "react";

import type { GraphResultData } from "../../types";
import { JsonTree } from "../JsonTree";

const GRAPH_VIEWPORT = {
  width: 920,
  height: 560,
};

export function GraphResultsView({ graph }: { graph?: GraphResultData }) {
  const [selectedNodeId, setSelectedNodeId] = useState<string>();
  const [selectedEdgeId, setSelectedEdgeId] = useState<string>();
  const [viewport, setViewport] = useState({ x: 0, y: 0, scale: 1 });
  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  useEffect(() => {
    setSelectedNodeId(graph?.nodes[0]?.id);
    setSelectedEdgeId(undefined);
    setViewport({ x: 0, y: 0, scale: 1 });
  }, [graph]);

  const layout = useMemo(() => {
    const nodes = graph?.nodes ?? [];
    return new Map(
      nodes.map((node, index) => {
        if (nodes.length === 1) {
          return [node.id, { x: 0, y: 0 }] as const;
        }

        const angle = (index / Math.max(nodes.length, 1)) * Math.PI * 2 - Math.PI / 2;
        const radius = Math.min(GRAPH_VIEWPORT.width, GRAPH_VIEWPORT.height) * 0.3;

        return [
          node.id,
          {
            x: Math.cos(angle) * radius,
            y: Math.sin(angle) * radius,
          },
        ] as const;
      }),
    );
  }, [graph]);

  const selectedNode = graph?.nodes.find((node) => node.id === selectedNodeId);
  const selectedEdge = graph?.edges.find((edge) => edge.id === selectedEdgeId);

  if (!graph || graph.nodes.length === 0) {
    return (
      <section className="db-table-shell flex h-full items-center justify-center">
        <p className="db-text-muted max-w-md text-center text-sm">
          No graph entities were found in this result set, so the graph view is unavailable.
        </p>
      </section>
    );
  }

  function handleWheel(event: ReactWheelEvent<SVGSVGElement>) {
    event.preventDefault();
    const nextScale = Math.min(2.5, Math.max(0.45, viewport.scale - event.deltaY * 0.0012));
    setViewport((current) => ({ ...current, scale: nextScale }));
  }

  function handlePointerDown(event: ReactPointerEvent<SVGSVGElement>) {
    if (event.target !== event.currentTarget) {
      return;
    }

    dragStateRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: viewport.x,
      originY: viewport.y,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setSelectedNodeId(undefined);
    setSelectedEdgeId(undefined);
  }

  function handlePointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    if (!dragStateRef.current || dragStateRef.current.pointerId !== event.pointerId) {
      return;
    }

    const deltaX = event.clientX - dragStateRef.current.startX;
    const deltaY = event.clientY - dragStateRef.current.startY;
    const { originX, originY } = dragStateRef.current;
    setViewport((current) => ({
      ...current,
      x: originX + deltaX,
      y: originY + deltaY,
    }));
  }

  function handlePointerUp(event: ReactPointerEvent<SVGSVGElement>) {
    if (dragStateRef.current?.pointerId === event.pointerId) {
      dragStateRef.current = null;
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  return (
    <section className="db-table-shell grid h-full min-h-0 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-h-0 overflow-hidden border-b border-[color:var(--db-border-strong)] xl:border-b-0 xl:border-r">
        <div className="db-panel-soft flex items-center justify-between border-b px-4 py-3">
          <div>
            <p className="db-text-muted text-xs font-semibold uppercase tracking-[0.22em]">
              Graph view
            </p>
            <p className="db-text-secondary mt-1 text-xs">
              {graph.nodes.length} nodes · {graph.edges.length} relationships
            </p>
            <p className="db-text-secondary mt-1 text-xs">
              Drag to pan, scroll to zoom, click a node or relationship for details.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="db-pill rounded-full px-3 py-1 text-xs transition"
              onClick={() =>
                setViewport((current) => ({
                  ...current,
                  scale: Math.max(0.45, current.scale - 0.15),
                }))
              }
            >
              -
            </button>
            <button
              type="button"
              className="db-pill rounded-full px-3 py-1 text-xs transition"
              onClick={() => setViewport({ x: 0, y: 0, scale: 1 })}
            >
              Reset
            </button>
            <button
              type="button"
              className="db-pill rounded-full px-3 py-1 text-xs transition"
              onClick={() =>
                setViewport((current) => ({
                  ...current,
                  scale: Math.min(2.5, current.scale + 0.15),
                }))
              }
            >
              +
            </button>
          </div>
        </div>
        <svg
          className="db-graph-canvas h-full w-full touch-none"
          viewBox={`${-GRAPH_VIEWPORT.width / 2} ${-GRAPH_VIEWPORT.height / 2} ${GRAPH_VIEWPORT.width} ${GRAPH_VIEWPORT.height}`}
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          <g transform={`translate(${viewport.x} ${viewport.y}) scale(${viewport.scale})`}>
            {graph.edges.map((edge) => {
              const start = layout.get(edge.startNodeId);
              const end = layout.get(edge.endNodeId);

              if (!start || !end) {
                return null;
              }

              const isSelected = selectedEdgeId === edge.id;
              const midX = (start.x + end.x) / 2;
              const midY = (start.y + end.y) / 2;

              return (
                <g
                  key={edge.id}
                  className="cursor-pointer"
                  onClick={() => {
                    setSelectedEdgeId(edge.id);
                    setSelectedNodeId(undefined);
                  }}
                >
                  <line
                    x1={start.x}
                    y1={start.y}
                    x2={end.x}
                    y2={end.y}
                    stroke={isSelected ? "var(--db-accent)" : "var(--db-info)"}
                    strokeOpacity={isSelected ? 0.95 : 0.55}
                    strokeWidth={isSelected ? 4 : 2.5}
                  />
                  <text
                    x={midX}
                    y={midY - 10}
                    textAnchor="middle"
                    className="select-none text-[11px] uppercase tracking-[0.14em]"
                    fill="var(--db-text-secondary)"
                  >
                    {edge.type}
                  </text>
                </g>
              );
            })}

            {graph.nodes.map((node) => {
              const point = layout.get(node.id);
              if (!point) {
                return null;
              }

              const isSelected = selectedNodeId === node.id;
              const label = node.labels[0] ?? "Node";

              return (
                <g
                  key={node.id}
                  className="cursor-pointer"
                  transform={`translate(${point.x} ${point.y})`}
                  onClick={() => {
                    setSelectedNodeId(node.id);
                    setSelectedEdgeId(undefined);
                  }}
                >
                  <circle
                    r={isSelected ? 34 : 28}
                    fill={
                      isSelected
                        ? "color-mix(in srgb, var(--db-accent) 82%, black 8%)"
                        : "var(--db-panel-soft-bg)"
                    }
                    fillOpacity={isSelected ? 0.9 : 0.95}
                    stroke={
                      isSelected
                        ? "color-mix(in srgb, var(--db-accent) 54%, white 38%)"
                        : "var(--db-info)"
                    }
                    strokeWidth={isSelected ? 4 : 2.5}
                  />
                  <text
                    y={-4}
                    textAnchor="middle"
                    className="pointer-events-none select-none text-[12px] font-semibold"
                    fill="var(--db-text-primary)"
                  >
                    {label}
                  </text>
                  <text
                    y={14}
                    textAnchor="middle"
                    className="pointer-events-none select-none text-[10px]"
                    fill="var(--db-text-muted)"
                  >
                    {truncateNodeId(node.id)}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
      </div>

      <aside className="db-panel-soft min-h-0 overflow-auto p-4">
        <h3 className="db-text-muted text-xs font-semibold uppercase tracking-[0.22em]">
          Inspector
        </h3>
        {selectedNode ? (
          <GraphInspectorCard title={selectedNode.labels.join(" · ") || "Node"} subtitle={`Node ${selectedNode.id}`}>
            <JsonTree value={selectedNode.properties} label="properties" />
          </GraphInspectorCard>
        ) : selectedEdge ? (
          <GraphInspectorCard title={selectedEdge.type} subtitle={`Relationship ${selectedEdge.id}`}>
            <div className="db-panel-muted db-text-secondary mb-3 rounded-2xl border p-3 text-xs">
              <div>{selectedEdge.startNodeId} → {selectedEdge.endNodeId}</div>
            </div>
            <JsonTree value={selectedEdge.properties} label="properties" />
          </GraphInspectorCard>
        ) : (
          <div className="db-panel-muted db-text-muted mt-4 rounded-2xl border border-dashed p-4 text-sm">
            Select a node or relationship to inspect its properties.
          </div>
        )}
      </aside>
    </section>
  );
}

function GraphInspectorCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <div className="db-panel-muted mt-4 rounded-[24px] border p-4">
      <p className="db-kicker text-[10px] font-semibold uppercase tracking-[0.18em]">
        {subtitle}
      </p>
      <h4 className="db-text-primary mt-2 text-lg font-medium">{title}</h4>
      <div className="mt-4">{children}</div>
    </div>
  );
}

function truncateNodeId(id: string) {
  return id.length > 14 ? `${id.slice(0, 6)}…${id.slice(-4)}` : id;
}
