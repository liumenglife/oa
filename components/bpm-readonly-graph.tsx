"use client";

import "@xyflow/react/dist/style.css";

import {
  Background,
  Controls,
  MarkerType,
  ReactFlow,
  type Edge,
} from "@xyflow/react";
import { useMemo } from "react";
import { bpmNodeTypes, type BpmCanvasFlowNode } from "@/components/bpm-flow-nodes";
import type { BpmWorkflowGraph, WorkflowNodeRunStatus } from "@/lib/bpm/types";
import type { WorkflowTrajectoryNode } from "@/lib/document-queries";

type BpmReadonlyGraphProps = {
  graph?: BpmWorkflowGraph;
  nodeRuns?: WorkflowTrajectoryNode[];
};

export function BpmReadonlyGraph({ graph, nodeRuns = [] }: BpmReadonlyGraphProps) {
  const { nodes, edges } = useMemo(() => {
    if (!graph) {
      return { nodes: [] as BpmCanvasFlowNode[], edges: [] as Edge[] };
    }

    const latestRunByNodeId = new Map<string, WorkflowTrajectoryNode>();
    for (const run of nodeRuns) {
      latestRunByNodeId.set(run.nodeId, run);
    }

    const flowNodes: BpmCanvasFlowNode[] = graph.nodes.map((node) => {
      const run = latestRunByNodeId.get(node.id);
      const runtimeStatus: WorkflowNodeRunStatus | "unvisited" = run ? run.status : "unvisited";

      let runtimeActors: string[] | undefined;
      if (run && run.tasks.length > 0) {
        const pendingNames = run.tasks
          .filter((t) => t.status === "pending")
          .map((t) => t.assigneeName);
        const allNames = run.tasks.map((t) => t.assigneeName);
        runtimeActors = pendingNames.length > 0 ? pendingNames : allNames;
      } else if (run && run.ccRecipientNames.length > 0) {
        runtimeActors = run.ccRecipientNames;
      }

      return {
        id: node.id,
        type: "bpmNode",
        position: node.position ?? { x: 80, y: 120 },
        draggable: false,
        selectable: false,
        data: {
          nodeType: node.type,
          name: node.name,
          approvalMode: node.approvalMode,
          runtimeStatus,
          runtimeActors,
          runtimeNote: run?.note || undefined,
        },
      };
    });

    const flowEdges: Edge[] = graph.edges.map((edge) => {
      const srcRun = latestRunByNodeId.get(edge.source);
      const tgtRun = latestRunByNodeId.get(edge.target);
      const isTraversed = Boolean(srcRun && srcRun.status === "completed" && tgtRun);

      return {
        id: edge.id,
        source: edge.source,
        target: edge.target,
        label: edge.label || (edge.isDefault ? "默认" : undefined),
        animated: Boolean(srcRun?.status === "completed" && tgtRun?.status === "active"),
        markerEnd: {
          type: MarkerType.ArrowClosed,
          width: 15,
          height: 15,
          color: isTraversed ? "#2563eb" : "#a1a1aa",
        },
        style: {
          strokeWidth: isTraversed ? 2 : 1.5,
          stroke: isTraversed ? "#2563eb" : "#d4d4d8",
          strokeDasharray: isTraversed ? undefined : "5 4",
        },
        labelStyle: {
          fontSize: 12,
          fill: isTraversed ? "#18181b" : "#71717a",
          fontWeight: isTraversed ? 600 : 400,
        },
        labelBgStyle: { fill: "#ffffff", fillOpacity: 0.92 },
        labelBgPadding: [6, 3] as [number, number],
      };
    });

    return { nodes: flowNodes, edges: flowEdges };
  }, [graph, nodeRuns]);

  if (!graph || nodes.length === 0) {
    return null;
  }

  return (
    <section className="list-panel bpm-readonly-panel" aria-labelledby="bpm-readonly-graph-title">
      <div className="bpm-readonly-header">
        <div>
          <h2 id="bpm-readonly-graph-title">实时 BPM 流程图</h2>
          <small>展示本单据提交时固化的流程拓扑与各节点实时状态</small>
        </div>
        <div className="bpm-legend" aria-label="节点状态图例">
          <span className="bpm-legend-item is-completed">已完成</span>
          <span className="bpm-legend-item is-active">当前处理中</span>
          <span className="bpm-legend-item is-returned">已退回</span>
          <span className="bpm-legend-item is-unvisited">未流转</span>
        </div>
      </div>

      <div className="bpm-readonly-canvas">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={bpmNodeTypes}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={false}
          panOnDrag
          zoomOnScroll={false}
          fitView
          fitViewOptions={{ padding: 0.22 }}
        >
          <Background gap={18} size={1} color="#e4e4e7" />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>
    </section>
  );
}
