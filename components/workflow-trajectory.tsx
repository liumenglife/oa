import {
  bpmApprovalModeLabels,
  bpmNodeRunStatusLabels,
  bpmNodeTypeLabels,
} from "@/lib/bpm/types";
import { approvalDecisionLabel, type WorkflowTrajectoryNode } from "@/lib/document-queries";

type WorkflowTrajectoryProps = {
  nodes?: WorkflowTrajectoryNode[];
};

function nodeStatusBadgeClass(status: WorkflowTrajectoryNode["status"]) {
  switch (status) {
    case "completed":
      return "badge badge-success";
    case "active":
      return "badge badge-accent";
    case "returned":
      return "badge badge-danger";
    case "cancelled":
      return "badge badge-neutral";
  }
}

function taskStatusBadgeClass(status: string) {
  switch (status) {
    case "approved":
      return "badge badge-success";
    case "rejected":
    case "returned":
      return "badge badge-danger";
    case "pending":
      return "badge badge-warning";
    default:
      return "badge badge-neutral";
  }
}

export function WorkflowTrajectory({ nodes }: WorkflowTrajectoryProps) {
  if (!nodes || nodes.length === 0) {
    return null;
  }

  return (
    <section className="list-panel workflow-trajectory" aria-labelledby="workflow-trajectory-title">
      <div className="trajectory-header">
        <h2 id="workflow-trajectory-title">流程执行轨迹</h2>
        <small>按 BPM 流程节点实时记录流转状态、处理人与分支路径</small>
      </div>
      <ol className="trajectory-list">
        {nodes.map((node, index) => (
          <li key={node.id} className={`trajectory-node is-${node.status}`}>
            <div className="trajectory-node-head">
              <div className="trajectory-node-title">
                <span className="trajectory-step-index">{index + 1}</span>
                <strong>{node.nodeName}</strong>
                <span className="badge badge-neutral">{bpmNodeTypeLabels[node.nodeType]}</span>
                {node.approvalMode ? (
                  <span className="badge badge-accent">{bpmApprovalModeLabels[node.approvalMode]}</span>
                ) : null}
              </div>
              <span className={nodeStatusBadgeClass(node.status)}>
                {bpmNodeRunStatusLabels[node.status]}
              </span>
            </div>

            {node.note ? <p className="trajectory-node-note">{node.note}</p> : null}

            {node.ccRecipientNames.length > 0 ? (
              <p className="trajectory-node-note">
                抄送人员：{node.ccRecipientNames.join("、")}
              </p>
            ) : null}

            {node.tasks.length > 0 ? (
              <ul className="trajectory-task-list">
                {node.tasks.map((task) => (
                  <li key={task.id} className="trajectory-task-row">
                    <div className="trajectory-task-main">
                      {node.approvalMode === "serial" && node.tasks.length > 1 ? (
                        <span className="trajectory-seq">第 {task.sequenceNo} 顺位</span>
                      ) : null}
                      <strong>{task.assigneeName}</strong>
                      {task.delegatedFromName ? (
                        <span className="badge badge-neutral">由 {task.delegatedFromName} 转办</span>
                      ) : null}
                      <span className={taskStatusBadgeClass(task.decision ?? task.status)}>
                        {approvalDecisionLabel(task.decision ?? task.status)}
                      </span>
                    </div>
                    {task.comment ? <p className="trajectory-task-comment">{task.comment}</p> : null}
                    <small>{task.actedAt}</small>
                  </li>
                ))}
              </ul>
            ) : null}

            <div className="trajectory-node-time">
              <span>进入时间：{node.enteredAt}</span>
              {node.completedAt ? <span>完成时间：{node.completedAt}</span> : null}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
