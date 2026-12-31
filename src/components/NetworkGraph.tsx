import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type Simulation,
} from 'd3-force';
import { select } from 'd3-selection';
import { zoom, zoomIdentity, type ZoomBehavior } from 'd3-zoom';
import { drag } from 'd3-drag';
import {
  Download,
  EyeOff,
  Filter,
  ImageDown,
  Maximize2,
  Pause,
  Play,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { CLUSTER_COLORS } from '../constants/graphTheme';
import { exportSvgDiagram, slugifyFilename } from '../utils/browserActions';
import type { GraphData, GraphLink, GraphNode, ViewMode } from '../types/corpus';

interface NetworkGraphProps {
  graphData: GraphData;
  viewMode: ViewMode;
  isLoading?: boolean;
  selectedWord: string | null;
  selectedPair: [string, string] | null;
  minWordFreq?: number;
  onLowerMinFreq?: () => void;
  onExcludeWord?: (word: string) => void;
  topLeftOverlay?: React.ReactNode;
  onSelectNode: (word: string) => void;
  onFocusNode: (word: string) => void;
  onSelectLink: (wordA: string, wordB: string) => void;
}

interface SimNode extends GraphNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

interface SimLink extends Omit<GraphLink, 'source' | 'target'> {
  source: SimNode;
  target: SimNode;
}

function getLinkSourceId(link: GraphLink): string {
  return typeof link.source === 'string' ? link.source : link.source.id;
}

function getLinkTargetId(link: GraphLink): string {
  return typeof link.target === 'string' ? link.target : link.target.id;
}

export const NetworkGraph: React.FC<NetworkGraphProps> = ({
  graphData,
  viewMode,
  isLoading = false,
  selectedWord,
  selectedPair,
  minWordFreq,
  onLowerMinFreq,
  onExcludeWord,
  topLeftOverlay,
  onSelectNode,
  onFocusNode,
  onSelectLink,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const zoomLayerRef = useRef<SVGGElement>(null);
  const zoomBehaviorRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const simulationRef = useRef<Simulation<SimNode, SimLink> | null>(null);
  const prevIsPausedRef = useRef(false);
  const hideLegendBtnRef = useRef<HTMLButtonElement>(null);
  const showLegendBtnRef = useRef<HTMLButtonElement>(null);
  const clearFilterBtnRef = useRef<HTMLButtonElement>(null);
  const zoomInBtnRef = useRef<HTMLButtonElement>(null);

  const [dimensions, setDimensions] = useState({ width: 820, height: 620 });
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [hoveredLinkId, setHoveredLinkId] = useState<string | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [zoomPercent, setZoomPercent] = useState(100);
  const [showClusterLegend, setShowClusterLegend] = useState(true);
  const [hoveredCluster, setHoveredCluster] = useState<number | null>(null);
  const [pinnedCluster, setPinnedCluster] = useState<number | null>(null);

  const activeClusterFilter = hoveredCluster ?? pinnedCluster;

  useEffect(() => {
    setHoveredNodeId(null);
    setHoveredLinkId(null);
    setHoveredCluster(null);
    setPinnedCluster(null);
  }, [graphData, viewMode]);

  // Live simulation state for smooth React rendering (single batched state prevents double renders)
  const [simState, setSimState] = useState<{
    nodes: SimNode[];
    links: SimLink[];
    generation: number;
  }>({ nodes: [], links: [], generation: 0 });
  const simNodes = simState.nodes;
  const simLinks = simState.links;
  const simGeneration = simState.generation;

  // Observe container resize (ignore sub-4px layout jitter so graph doesn't restart unnecessarily)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 100 && rect.height > 100) {
        setDimensions((prev) =>
          Math.abs(prev.width - rect.width) < 4 && Math.abs(prev.height - rect.height) < 4
            ? prev
            : { width: rect.width, height: rect.height }
        );
      }
    };
    updateSize();
    if (typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Compute node radii based on frequency / focal role
  const radiusByWord = useMemo(() => {
    const map = new Map<string, number>();
    const freqs = graphData.nodes.map((n) => n.frequency);
    const maxFreq = Math.max(1, ...freqs);
    const minFreq = Math.min(maxFreq, ...freqs);

    for (const node of graphData.nodes) {
      if (node.isFocal) {
        map.set(node.id, 28);
        continue;
      }
      const norm =
        maxFreq === minFreq ? 0.5 : (node.frequency - minFreq) / (maxFreq - minFreq);
      const r = viewMode === 'ego' ? 11 + Math.sqrt(norm) * 11 : 10 + Math.sqrt(norm) * 14;
      map.set(node.id, r);
    }
    return map;
  }, [graphData.nodes, viewMode]);

  // Setup D3 Zoom whenever SVG is mounted
  useEffect(() => {
    const svgEl = svgRef.current;
    const zoomLayerEl = zoomLayerRef.current;
    if (!svgEl || !zoomLayerEl) return;

    const zoomBehavior = zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.25, 4])
      .on('zoom', (event) => {
        select(zoomLayerEl).attr('transform', event.transform.toString());
        const nextPct = Math.round(event.transform.k * 100);
        setZoomPercent((prev) => (prev === nextPct ? prev : nextPct));
      });

    select(svgEl).call(zoomBehavior).on('dblclick.zoom', null);
    zoomBehaviorRef.current = zoomBehavior;

    return () => {
      select(svgEl).on('.zoom', null);
    };
  }, [graphData.nodes.length > 0]);

  // Run D3 Force Simulation whenever graphData changes
  useEffect(() => {
    if (simulationRef.current) {
      simulationRef.current.stop();
    }

    const cx = dimensions.width / 2;
    const cy = dimensions.height / 2;

    if (graphData.nodes.length === 0) {
      setSimState((prev) => ({ nodes: [], links: [], generation: prev.generation }));
      return;
    }

    // Seed initial radial positions so layout settles rapidly & deterministically
    const nonFocalCount = Math.max(1, graphData.nodes.filter((n) => !n.isFocal).length);
    let ringIdx = 0;
    const nodesCopy: SimNode[] = graphData.nodes.map((n) => {
      if (n.isFocal) {
        return {
          ...n,
          x: cx,
          y: cy,
          vx: 0,
          vy: 0,
          fx: cx,
          fy: cy,
        };
      }
      const angle = (ringIdx / nonFocalCount) * Math.PI * 2;
      const dist = viewMode === 'ego' ? 175 + (ringIdx % 3) * 38 : 110 + (ringIdx % 4) * 55;
      ringIdx += 1;
      return {
        ...n,
        x: cx + Math.cos(angle) * dist,
        y: cy + Math.sin(angle) * dist,
        vx: 0,
        vy: 0,
      };
    });

    const nodeById = new Map(nodesCopy.map((n) => [n.id, n]));
    const linksCopy: SimLink[] = [];
    for (const l of graphData.links) {
      const s = nodeById.get(getLinkSourceId(l));
      const t = nodeById.get(getLinkTargetId(l));
      if (s && t) {
        linksCopy.push({
          ...l,
          source: s,
          target: t,
        });
      }
    }

    const sim = forceSimulation<SimNode>(nodesCopy)
      .force(
        'link',
        forceLink<SimNode, SimLink>(linksCopy)
          .id((d) => d.id)
          .distance((d) => {
            if (viewMode === 'ego' && d.isFocalLink) {
              // Stronger connection -> closer to focal center!
              return 110 + (1 - d.normalizedWeight) * 145;
            }
            return 85 + (1 - d.normalizedWeight) * 95;
          })
          .strength((d) => (d.isFocalLink ? 0.65 : 0.25 + d.normalizedWeight * 0.4))
      )
      .force(
        'charge',
        forceManyBody<SimNode>().strength((d) => (d.isFocal ? -680 : viewMode === 'ego' ? -360 : -290))
      )
      .force(
        'collide',
        forceCollide<SimNode>()
          .radius((d) => Math.max((radiusByWord.get(d.id) ?? 14) + 22, d.label.length * 3.6 + 18))
          .iterations(2)
      )
      .force('center', forceCenter(cx, cy).strength(0.08))
      .force('x', forceX<SimNode>(cx).strength(0.04))
      .force('y', forceY<SimNode>(cy).strength(0.04))
      .alphaDecay(0.055);

    // Pre-warm layout to equilibrium so nodes settle immediately without post-render drift
    sim.tick(125);
    setSimState((prev) => ({
      nodes: [...nodesCopy],
      links: [...linksCopy],
      generation: prev.generation + 1,
    }));

    sim.on('tick', () => {
      setSimState((prev) => ({
        nodes: [...nodesCopy],
        links: [...linksCopy],
        generation: prev.generation,
      }));
    });

    if (isPaused || sim.alpha() <= sim.alphaMin()) {
      sim.stop();
    }

    simulationRef.current = sim;

    return () => {
      sim.stop();
    };
  }, [graphData, viewMode, dimensions.width, dimensions.height, radiusByWord]);

  // Reset zoom smoothly only when switching focal word, corpus, or graph view mode (not on resize)
  useEffect(() => {
    if (svgRef.current && zoomBehaviorRef.current) {
      select(svgRef.current).call(zoomBehaviorRef.current.transform, zoomIdentity);
    }
  }, [graphData, viewMode]);

  // Pause / resume simulation only when pause state changes (do not re-heat pre-warmed layout on mount)
  useEffect(() => {
    if (prevIsPausedRef.current === isPaused) return;
    prevIsPausedRef.current = isPaused;
    const sim = simulationRef.current;
    if (!sim) return;
    if (isPaused) {
      sim.stop();
    } else {
      sim.alpha(0.35).restart();
    }
  }, [isPaused]);

  // Attach D3 Drag to nodes
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || simNodes.length === 0) return;

    const nodeById = new Map(simNodes.map((n) => [n.id, n]));
    const nodeSelection = select(svgEl).selectAll<SVGGElement, SimNode>('g.graph-node');
    nodeSelection.each(function () {
      const id = this.getAttribute('data-node-id');
      const nodeData = id ? nodeById.get(id) : undefined;
      if (nodeData) {
        select<SVGGElement, SimNode>(this).datum(nodeData);
      }
    });

    let didDrag = false;
    const dragBehavior = drag<SVGGElement, SimNode>()
      .on('start', (_event, d) => {
        didDrag = false;
        if (!d) return;
      })
      .on('drag', (event, d) => {
        if (!d) return;
        if (!didDrag) {
          didDrag = true;
          if (!event.active && simulationRef.current && !isPaused) {
            simulationRef.current.alphaTarget(0.25).restart();
          }
        }
        d.fx = event.x;
        d.fy = event.y;
        setSimState((prev) => ({ ...prev, nodes: [...prev.nodes] }));
      })
      .on('end', (event, d) => {
        if (!didDrag || !d) return;
        didDrag = false;
        if (!event.active && simulationRef.current && !isPaused) {
          simulationRef.current.alphaTarget(0);
        }
        // Keep focal node pinned if dragged, release others unless user wants them floating
        if (!d.isFocal) {
          d.fx = null;
          d.fy = null;
        }
      });

    nodeSelection.call(dragBehavior);
  }, [simGeneration, isPaused]);

  const handleZoomBy = (factor: number) => {
    if (!svgRef.current || !zoomBehaviorRef.current) return;
    zoomBehaviorRef.current.scaleBy(select(svgRef.current), factor);
  };

  const handleResetView = () => {
    if (!svgRef.current || !zoomBehaviorRef.current) return;
    if (simNodes.length === 0) {
      zoomBehaviorRef.current.transform(select(svgRef.current), zoomIdentity);
      return;
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (const node of simNodes) {
      const r = radiusByWord.get(node.id) ?? 14;
      const halfLabelW = Math.max(r + 8, node.label.length * 3.8);
      minX = Math.min(minX, node.x - halfLabelW);
      maxX = Math.max(maxX, node.x + halfLabelW);
      minY = Math.min(minY, node.y - r - 12);
      maxY = Math.max(maxY, node.y + r + 24);
    }

    const boxW = Math.max(1, maxX - minX);
    const boxH = Math.max(1, maxY - minY);
    const padX = 56;
    const padY = 72;
    const availW = Math.max(120, dimensions.width - padX * 2);
    const availH = Math.max(120, dimensions.height - padY * 2);
    const scale = Math.min(1.5, Math.max(0.28, Math.min(availW / boxW, availH / boxH)));

    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    const tx = dimensions.width / 2 - centerX * scale;
    const ty = dimensions.height / 2 - centerY * scale;

    zoomBehaviorRef.current.transform(
      select(svgRef.current),
      zoomIdentity.translate(tx, ty).scale(scale)
    );
  };

  const keyHandlersRef = useRef({ handleZoomBy, handleResetView, pinnedCluster });
  keyHandlersRef.current = { handleZoomBy, handleResetView, pinnedCluster };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"]')) return;
      if (e.key === 'Escape' && keyHandlersRef.current.pinnedCluster !== null) {
        const hadClearFocus = document.activeElement === clearFilterBtnRef.current;
        setPinnedCluster(null);
        if (hadClearFocus) {
          requestAnimationFrame(() => hideLegendBtnRef.current?.focus());
        }
        return;
      }
      const activeEl = document.activeElement as HTMLElement | null;
      const tag = activeEl?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || activeEl?.isContentEditable) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        keyHandlersRef.current.handleZoomBy(1.25);
      } else if (e.key === '-') {
        e.preventDefault();
        keyHandlersRef.current.handleZoomBy(0.8);
      } else if (e.key === '0') {
        e.preventDefault();
        keyHandlersRef.current.handleResetView();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleExportSvg = () => {
    exportSvgDiagram(
      svgRef.current,
      dimensions.width,
      dimensions.height,
      `scripture-web-${slugifyFilename(selectedWord ?? 'network', 'network')}`,
      'svg',
      true
    );
  };

  const handleExportPng = () => {
    exportSvgDiagram(
      svgRef.current,
      dimensions.width,
      dimensions.height,
      `scripture-web-${slugifyFilename(selectedWord ?? 'network', 'network')}`,
      'png',
      true
    );
  };

  // Highlight sets for hover & selection
  const activeNeighborIds = useMemo(() => {
    const target = hoveredNodeId ?? selectedWord;
    if (!target) return null;
    const set = new Set<string>([target]);
    for (const l of simLinks) {
      if (l.source.id === target) set.add(l.target.id);
      if (l.target.id === target) set.add(l.source.id);
    }
    return set;
  }, [hoveredNodeId, selectedWord, simLinks]);

  const hoveredLink = useMemo(
    () => simLinks.find((l) => l.id === hoveredLinkId) ?? null,
    [simLinks, hoveredLinkId]
  );

  const hoveredNode = useMemo(
    () => simNodes.find((n) => n.id === hoveredNodeId) ?? null,
    [simNodes, hoveredNodeId]
  );

  const selectedNode = useMemo(
    () => (selectedWord ? simNodes.find((n) => n.id === selectedWord) ?? null : null),
    [simNodes, selectedWord]
  );

  const selectedPairId = selectedPair ? [...selectedPair].sort().join('::') : null;

  // Summarize color clusters by their strongest representative words
  const clusterSummaries = useMemo(() => {
    if (viewMode !== 'global' || graphData.nodes.length === 0) return [];
    const byCluster = new Map<number, GraphNode[]>();
    for (const node of graphData.nodes) {
      const list = byCluster.get(node.cluster) ?? [];
      list.push(node);
      byCluster.set(node.cluster, list);
    }
    return [...byCluster.entries()]
      .sort((a, b) => b[1].length - a[1].length || a[0] - b[0])
      .map(([cluster, nodes]) => {
        const sorted = [...nodes].sort((a, b) => b.totalStrength - a.totalStrength);
        return {
          cluster,
          color: CLUSTER_COLORS[cluster % CLUSTER_COLORS.length],
          topLabels: sorted.slice(0, 3).map((n) => n.label),
          topNodeId: sorted[0]?.id ?? '',
          count: nodes.length,
        };
      });
  }, [viewMode, graphData.nodes]);

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full overflow-hidden bg-[#FAF7F2]"
      style={{
        backgroundImage:
          'radial-gradient(circle at 50% 45%, rgba(254, 243, 199, 0.38) 0%, rgba(250, 247, 242, 0.85) 60%), radial-gradient(#D9CFC1 1px, transparent 1px)',
        backgroundSize: '100% 100%, 24px 24px',
      }}
    >
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {selectedPair
          ? `Inspecting passages linking ${
              simNodes.find((n) => n.id === selectedPair[0])?.label ?? selectedPair[0]
            } and ${
              simNodes.find((n) => n.id === selectedPair[1])?.label ?? selectedPair[1]
            }.`
          : selectedWord
            ? `Selected word: ${selectedNode?.label ?? selectedWord}. Showing ${simNodes.length} words and ${simLinks.length} connections.`
            : `Showing ${simNodes.length} words and ${simLinks.length} connections.`}
      </div>
      {graphData.nodes.length === 0 ? (
        isLoading ? (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <div className="max-w-sm rounded-2xl border border-[#E5DDD0] bg-white/90 px-6 py-5 shadow-sm">
              <div className="mx-auto mb-2.5 h-3 w-3 animate-ping rounded-full bg-[#B45309]" />
              <p className="font-serif-editorial text-lg font-medium text-[#2A241E]">
                Building proximity network…
              </p>
              <p className="mt-1 text-xs text-[#7A6F61]">
                Indexing scripture passages and word relationships
              </p>
            </div>
          </div>
        ) : (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <div className="max-w-md rounded-2xl border border-[#E5DDD0] bg-white/90 p-7 shadow-sm">
              <p className="font-serif-editorial text-xl font-medium text-[#2A241E]">
                No matching connections found
              </p>
              <p className="mt-2 text-sm leading-relaxed text-[#6E655A]">
                {minWordFreq && minWordFreq > 1
                  ? `No connected words meet the current ${minWordFreq}× minimum appearance threshold.`
                  : 'Try widening the proximity window or choosing another word from the sidebar.'}
              </p>
              {minWordFreq && minWordFreq > 1 && onLowerMinFreq && (
                <button
                  type="button"
                  onClick={() => {
                    onLowerMinFreq();
                    requestAnimationFrame(() => {
                      const nextTarget =
                        svgRef.current?.querySelector<SVGGElement>('g.graph-node') ??
                        zoomInBtnRef.current;
                      nextTarget?.focus();
                    });
                  }}
                  className="mt-4 rounded-xl bg-[#B45309] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#92400E]"
                >
                  Lower minimum from {minWordFreq}× to 1×
                </button>
              )}
            </div>
          </div>
        )
      ) : (
        <svg
          ref={svgRef}
          aria-label="Interactive scripture word proximity network"
          onClick={() => {
            if (pinnedCluster !== null) setPinnedCluster(null);
          }}
          className="h-full w-full cursor-grab active:cursor-grabbing select-none"
          viewBox={`0 0 ${dimensions.width} ${dimensions.height}`}
        >
          <defs>
            <filter id="focal-glow" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          <g ref={zoomLayerRef}>
            {/* Edges */}
            <g>
              {simLinks.map((link) => {
                const isSelectedLink = selectedPairId === link.id;
                const isHovered = hoveredLinkId === link.id;
                const touchesHoveredNode =
                  hoveredNodeId !== null &&
                  (link.source.id === hoveredNodeId || link.target.id === hoveredNodeId);
                const touchesSelectedNode =
                  hoveredNodeId === null &&
                  selectedWord !== null &&
                  (link.source.id === selectedWord || link.target.id === selectedWord);
                const matchesActiveCluster =
                  activeClusterFilter !== null &&
                  link.source.cluster === activeClusterFilter &&
                  link.target.cluster === activeClusterFilter;

                const isHighlighted =
                  isSelectedLink ||
                  isHovered ||
                  touchesHoveredNode ||
                  touchesSelectedNode ||
                  matchesActiveCluster;
                const isDimmed =
                  (hoveredNodeId !== null ||
                    selectedWord !== null ||
                    hoveredLinkId !== null ||
                    activeClusterFilter !== null) &&
                  !isHighlighted &&
                  !isSelectedLink;

                // Subtle curved arc for visual clarity
                const dx = link.target.x - link.source.x;
                const dy = link.target.y - link.source.y;
                const dr = Math.sqrt(dx * dx + dy * dy);
                const offset = link.isFocalLink ? 0 : Math.min(24, dr * 0.12);
                const mx = (link.source.x + link.target.x) / 2 - (dy / (dr || 1)) * offset;
                const my = (link.source.y + link.target.y) / 2 + (dx / (dr || 1)) * offset;

                const strokeColor = isSelectedLink
                  ? '#B45309'
                  : isHovered || touchesHoveredNode
                    ? '#92400E'
                    : link.isFocalLink
                      ? '#B89B72'
                      : '#C4B8A6';

                const strokeWidth = isSelectedLink || isHovered
                  ? 2.2 + link.normalizedWeight * 4.5
                  : 1 + link.normalizedWeight * 3.8;

                return (
                  <g key={link.id}>
                    {/* Invisible wider hit target for effortless link clicking */}
                    <path
                      d={`M ${link.source.x} ${link.source.y} Q ${mx} ${my} ${link.target.x} ${link.target.y}`}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={14}
                      role="button"
                      tabIndex={0}
                      aria-pressed={isSelectedLink}
                      aria-label={`Inspect connection between ${link.source.label} and ${link.target.label} (${link.cooccurrenceCount} shared passages)`}
                      className="cursor-pointer focus-visible:outline-2 focus-visible:outline-[#B45309]"
                      onMouseEnter={() => setHoveredLinkId(link.id)}
                      onMouseLeave={() => setHoveredLinkId(null)}
                      onFocus={() => setHoveredLinkId(link.id)}
                      onBlur={() => setHoveredLinkId((prev) => (prev === link.id ? null : prev))}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectLink(link.source.id, link.target.id);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          e.stopPropagation();
                          onSelectLink(link.source.id, link.target.id);
                        }
                      }}
                    />
                    <path
                      d={`M ${link.source.x} ${link.source.y} Q ${mx} ${my} ${link.target.x} ${link.target.y}`}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth={strokeWidth}
                      strokeLinecap="round"
                      strokeOpacity={
                        isSelectedLink || isHovered
                          ? 0.92
                          : isDimmed
                            ? 0.12
                            : link.isFocalLink
                              ? 0.35 + link.normalizedWeight * 0.45
                              : 0.25 + link.normalizedWeight * 0.4
                      }
                      className="pointer-events-none transition-opacity duration-150"
                    />
                  </g>
                );
              })}
            </g>

            {/* Nodes */}
            <g>
              {simNodes.map((node) => {
                const r = radiusByWord.get(node.id) ?? 14;
                const color = CLUSTER_COLORS[node.cluster % CLUSTER_COLORS.length];
                const isSelected = selectedWord === node.id;
                const isHovered = hoveredNodeId === node.id;
                const isInPair =
                  selectedPair !== null &&
                  (selectedPair[0] === node.id || selectedPair[1] === node.id);

                const isClusterSpotlit =
                  activeClusterFilter !== null && node.cluster === activeClusterFilter;

                const isActive =
                  isSelected ||
                  isHovered ||
                  isInPair ||
                  isClusterSpotlit ||
                  (hoveredLink !== null &&
                    (hoveredLink.source.id === node.id || hoveredLink.target.id === node.id)) ||
                  (activeNeighborIds !== null && activeNeighborIds.has(node.id));

                const isDimmed =
                  (hoveredNodeId !== null ||
                    hoveredLinkId !== null ||
                    selectedWord !== null ||
                    activeClusterFilter !== null) &&
                  !isActive;

                const fontSize = node.isFocal ? 15 : r > 17 ? 13 : 11.5;

                return (
                  <g
                    key={node.id}
                    data-node-id={node.id}
                    role="button"
                    tabIndex={0}
                    aria-pressed={isSelected}
                    aria-label={`${node.label}, ${node.frequency} occurrences${
                      node.isFocal ? ', focal word' : ''
                    }. Press Enter to inspect, Shift+Enter to re-center.`}
                    className="graph-node cursor-pointer focus-visible:outline-2 focus-visible:outline-[#B45309]"
                    transform={`translate(${node.x}, ${node.y})`}
                    style={{
                      opacity: isDimmed ? 0.25 : 1,
                      transition: 'opacity 160ms ease',
                    }}
                    onMouseEnter={() => setHoveredNodeId(node.id)}
                    onMouseLeave={() => setHoveredNodeId(null)}
                    onFocus={() => setHoveredNodeId(node.id)}
                    onBlur={() => setHoveredNodeId((prev) => (prev === node.id ? null : prev))}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectNode(node.id);
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      onFocusNode(node.id);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        e.stopPropagation();
                        if (e.shiftKey) {
                          onFocusNode(node.id);
                        } else {
                          onSelectNode(node.id);
                        }
                      }
                    }}
                  >
                    {/* Halo ring for focal, selected, or hovered nodes */}
                    {(node.isFocal || isSelected || isHovered || isInPair) && (
                      <circle
                        r={r + (node.isFocal ? 7 : 5)}
                        fill="none"
                        stroke={node.isFocal || isSelected || isInPair ? '#D97706' : color}
                        strokeWidth={node.isFocal || isSelected ? 2.5 : 2}
                        strokeOpacity={0.45}
                      />
                    )}

                    <circle
                      r={r}
                      fill={node.isFocal ? '#B45309' : color}
                      fillOpacity={node.isFocal ? 0.96 : 0.88}
                      stroke="#FAF7F2"
                      strokeWidth={node.isFocal ? 3 : 2}
                      filter={node.isFocal ? 'url(#focal-glow)' : undefined}
                    />

                    {/* Crisp pill-outlined text label */}
                    <text
                      y={r + 14}
                      textAnchor="middle"
                      fontSize={fontSize}
                      fontWeight={node.isFocal || isSelected || isHovered ? 700 : 600}
                      fill="#1F1C18"
                      stroke="#FAF7F2"
                      strokeWidth={4}
                      paintOrder="stroke"
                      strokeLinejoin="round"
                      className="pointer-events-none select-none"
                    >
                      {node.label}
                    </text>
                  </g>
                );
              })}
            </g>
          </g>
        </svg>
      )}

      {/* Non-overlapping Top Overlay Row (flexbox prevents collisions at any width) */}
      <div className="pointer-events-none absolute inset-x-3.5 top-3 z-10 flex flex-wrap items-start justify-between gap-2">
        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          {topLeftOverlay}
        </div>

        <div className="pointer-events-auto ml-auto flex items-center gap-2.5 rounded-full border border-[#E6DEC8] bg-white/90 px-3 py-1.5 text-[11px] text-[#5C5347] shadow-sm backdrop-blur-sm">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#B45309]" />
            <span>Size = freq</span>
          </span>
          <span className="text-[#D4CBB8]">•</span>
          <span>Line = closeness</span>
          <span className="hidden xl:inline text-[#D4CBB8]">•</span>
          <span className="hidden xl:inline">Double-click to center</span>
        </div>
      </div>

      {/* Floating hover / touch-selected inspection card (positioned cleanly above bottom-left controls) */}
      {(hoveredLink ||
        (hoveredNode && (hoveredNode.id !== selectedWord || selectedNode?.isFocal))) ? (
        <div className="pointer-events-none absolute bottom-16 left-4 z-10 max-w-xs rounded-xl border border-[#E5DDD0] bg-white/95 px-3.5 py-2.5 shadow-md backdrop-blur-sm">
          {hoveredLink ? (
            <div>
              <div className="flex items-center gap-1.5 text-sm font-semibold text-[#1F1C18]">
                <span className="text-[#B45309]">{hoveredLink.source.label}</span>
                <span className="text-[#9E9384]">↔</span>
                <span className="text-[#355C7D]">{hoveredLink.target.label}</span>
              </div>
              <div className="mt-1 grid grid-cols-3 gap-2 text-[11px] text-[#6E655A]">
                <div>
                  <div className="text-[#9E9384]">Co-occurs</div>
                  <div className="font-semibold text-[#1F1C18]">
                    {hoveredLink.cooccurrenceCount}×
                  </div>
                </div>
                <div>
                  <div className="text-[#9E9384]">Avg Dist</div>
                  <div className="font-semibold text-[#1F1C18]">
                    {hoveredLink.avgDistance.toFixed(1)} wds
                  </div>
                </div>
                <div>
                  <div className="text-[#9E9384]">Score</div>
                  <div className="font-semibold text-[#1F1C18]">
                    {hoveredLink.score.toFixed(1)}
                  </div>
                </div>
              </div>
              <div className="mt-1.5 text-[11px] font-medium text-[#B45309]">
                Click line to read matching passages →
              </div>
            </div>
          ) : hoveredNode ? (
            <div>
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-serif-editorial text-base font-semibold text-[#1F1C18]">
                  {hoveredNode.label}
                </span>
                <span className="text-xs font-medium text-[#6E655A]">
                  {hoveredNode.frequency.toLocaleString()} appearances
                </span>
              </div>
              {hoveredNode.avgDistToFocal !== undefined && !hoveredNode.isFocal && (
                <div className="mt-1 text-xs text-[#6E655A]">
                  Avg distance to focus:{' '}
                  <span className="font-semibold text-[#1F1C18]">
                    {hoveredNode.avgDistToFocal.toFixed(1)} words
                  </span>
                </div>
              )}
              <div className="mt-1 text-[11px] text-[#9E9384]">
                Click to inspect · Double-click to re-center
              </div>
            </div>
          ) : null}
        </div>
      ) : selectedNode && !selectedNode.isFocal ? (
        <div className="pointer-events-auto absolute bottom-16 left-4 z-10 flex items-center gap-3 rounded-xl border border-[#E5DDD0] bg-white/95 px-3.5 py-2 shadow-md backdrop-blur-sm">
          <div>
            <div className="font-serif-editorial text-sm font-semibold text-[#1F1C18]">
              {selectedNode.label}
            </div>
            <div className="text-[11px] text-[#6E655A]">
              {selectedNode.frequency.toLocaleString()}×
              {selectedNode.avgDistToFocal !== undefined
                ? ` · avg ${selectedNode.avgDistToFocal.toFixed(1)} wds`
                : ''}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onFocusNode(selectedNode.id)}
              className="rounded-lg bg-[#FEF3C7] px-2.5 py-1 text-[11px] font-semibold text-[#92400E] transition hover:bg-[#FDE68A]"
            >
              Re-center
            </button>
            {onExcludeWord && (
              <button
                type="button"
                onClick={() => {
                  onExcludeWord(selectedNode.id);
                  requestAnimationFrame(() => {
                    const nextTarget =
                      svgRef.current?.querySelector<SVGGElement>('g.graph-node') ??
                      zoomInBtnRef.current;
                    nextTarget?.focus();
                  });
                }}
                title={`Hide "${selectedNode.label}" from analysis`}
                aria-label={`Exclude ${selectedNode.label}`}
                className="rounded-lg border border-[#E5DDD0] bg-[#FAF7F2] p-1 text-[#7A6F61] transition hover:border-[#B84A39]/50 hover:bg-[#FEF2F2] hover:text-[#B84A39]"
              >
                <EyeOff className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      ) : null}

      {/* Bottom-right Cluster Legend (Thematic Map mode) */}
      {clusterSummaries.length > 0 && (
        <div className="absolute right-3.5 bottom-4 z-10 max-w-[260px]">
          {showClusterLegend ? (
            <div className="rounded-2xl border border-[#E5DDD0] bg-white/92 p-3 shadow-sm backdrop-blur-sm">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#7A6F61]">
                  Thematic Clusters
                </span>
                <div className="flex items-center gap-2">
                  {pinnedCluster !== null && (
                    <button
                      ref={clearFilterBtnRef}
                      type="button"
                      onClick={() => {
                        setPinnedCluster(null);
                        hideLegendBtnRef.current?.focus();
                      }}
                      className="text-[10px] font-semibold text-[#B45309] hover:underline"
                    >
                      Clear filter
                    </button>
                  )}
                  <button
                    ref={hideLegendBtnRef}
                    type="button"
                    aria-label="Hide cluster legend"
                    aria-expanded={true}
                    onClick={() => {
                      setShowClusterLegend(false);
                      requestAnimationFrame(() => showLegendBtnRef.current?.focus());
                    }}
                    className="text-[10px] font-medium text-[#9E9384] hover:text-[#1F1C18]"
                  >
                    Hide
                  </button>
                </div>
              </div>
              <div className="space-y-1">
                {clusterSummaries.map((c) => {
                  const isPinned = pinnedCluster === c.cluster;
                  const isSpotlit = activeClusterFilter === c.cluster;
                  return (
                    <div
                      key={c.cluster}
                      onMouseEnter={() => setHoveredCluster(c.cluster)}
                      onMouseLeave={() => setHoveredCluster(null)}
                      onFocus={() => setHoveredCluster(c.cluster)}
                      onBlur={(e) => {
                        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                          setHoveredCluster((cur) => (cur === c.cluster ? null : cur));
                        }
                      }}
                      className={`flex items-center gap-1 rounded-lg px-1 py-0.5 transition ${
                        isPinned
                          ? 'bg-[#FEF3C7]/75'
                          : isSpotlit
                            ? 'bg-[#FAF6EE]'
                            : 'hover:bg-[#FAF6EE]'
                      }`}
                    >
                      <button
                        type="button"
                        aria-pressed={Boolean(c.topNodeId && selectedWord === c.topNodeId)}
                        onClick={() => c.topNodeId && onSelectNode(c.topNodeId)}
                        className="flex min-w-0 flex-1 items-center gap-2 px-0.5 py-0.5 text-left text-[11px]"
                      >
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: c.color }}
                        />
                        <span className="truncate font-medium text-[#2A241E]">
                          {c.topLabels.join(' · ')}
                        </span>
                        <span className="ml-auto shrink-0 text-[10px] text-[#9E9384]">
                          {c.count}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPinnedCluster((cur) => (cur === c.cluster ? null : c.cluster))
                        }
                        title={
                          isPinned
                            ? 'Show all thematic clusters'
                            : `Isolate cluster: ${c.topLabels[0]}`
                        }
                        aria-label={
                          isPinned
                            ? `Show all thematic clusters`
                            : `Isolate cluster ${c.topLabels[0]}`
                        }
                        aria-pressed={isPinned}
                        className={`rounded p-1 transition ${
                          isPinned
                            ? 'bg-[#B45309] text-white'
                            : 'text-[#A49888] hover:bg-white hover:text-[#92400E]'
                        }`}
                      >
                        <Filter className="h-2.5 w-2.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <button
              ref={showLegendBtnRef}
              type="button"
              aria-label="Show thematic clusters legend"
              aria-expanded={false}
              onClick={() => {
                setShowClusterLegend(true);
                requestAnimationFrame(() => hideLegendBtnRef.current?.focus());
              }}
              className="rounded-full border border-[#E5DDD0] bg-white/92 px-3 py-1.5 text-[11px] font-semibold text-[#5C5347] shadow-sm backdrop-blur-sm hover:text-[#1F1C18]"
            >
              Show Clusters ({clusterSummaries.length})
            </button>
          )}
        </div>
      )}

      {/* Bottom-left Graph Controls */}
      <div className="absolute bottom-4 left-4 flex items-center gap-1 rounded-xl border border-[#E5DDD0] bg-white/92 p-1 shadow-sm backdrop-blur-sm">
        <button
          ref={zoomInBtnRef}
          type="button"
          onClick={() => handleZoomBy(1.25)}
          title="Zoom in"
          aria-label="Zoom in"
          className="rounded-lg p-2 text-[#5C5347] transition hover:bg-[#F3ECE0] hover:text-[#1F1C18]"
        >
          <ZoomIn className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => handleZoomBy(0.8)}
          title="Zoom out"
          aria-label="Zoom out"
          className="rounded-lg p-2 text-[#5C5347] transition hover:bg-[#F3ECE0] hover:text-[#1F1C18]"
        >
          <ZoomOut className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={handleResetView}
          title="Fit graph to view (0)"
          aria-label="Fit graph to view"
          className="inline-flex items-center gap-1 rounded-lg px-2 py-2 text-[#5C5347] transition hover:bg-[#F3ECE0] hover:text-[#1F1C18]"
        >
          <Maximize2 className="h-4 w-4" />
          <span className="hidden text-[11px] font-semibold tabular-nums sm:inline">
            {zoomPercent}%
          </span>
        </button>
        <div className="mx-0.5 h-4 w-px bg-[#E5DDD0]" />
        <button
          type="button"
          onClick={() => setIsPaused((p) => !p)}
          title={isPaused ? 'Resume layout physics' : 'Freeze layout'}
          aria-label={isPaused ? 'Resume layout physics' : 'Freeze layout'}
          aria-pressed={isPaused}
          className="rounded-lg p-2 text-[#5C5347] transition hover:bg-[#F3ECE0] hover:text-[#1F1C18]"
        >
          {isPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={handleExportSvg}
          title="Download graph as SVG"
          aria-label="Download graph as SVG"
          className="rounded-lg p-2 text-[#5C5347] transition hover:bg-[#F3ECE0] hover:text-[#1F1C18]"
        >
          <Download className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={handleExportPng}
          title="Download graph as PNG image"
          aria-label="Download graph as PNG image"
          className="rounded-lg p-2 text-[#5C5347] transition hover:bg-[#F3ECE0] hover:text-[#1F1C18]"
        >
          <ImageDown className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
