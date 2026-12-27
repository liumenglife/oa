"use client";

import { useState } from "react";
import { FreeFlowBuilder } from "@/components/free-flow-builder";
import type { FreeFlowPlanConfig } from "@/lib/bpm/free-flow";
import type { OrgDirectorySnapshot } from "@/lib/bpm/types";

type FreeFlowDraftFieldProps = {
  initialPlan: FreeFlowPlanConfig;
  directory: OrgDirectorySnapshot;
  creatorId: string;
};

export function FreeFlowDraftField({
  initialPlan,
  directory,
  creatorId,
}: FreeFlowDraftFieldProps) {
  const [plan, setPlan] = useState<FreeFlowPlanConfig>(initialPlan);

  return (
    <>
      <input type="hidden" name="freeFlowPlanJson" value={JSON.stringify(plan)} />
      <FreeFlowBuilder
        value={plan}
        onChange={setPlan}
        directory={directory}
        creatorId={creatorId}
      />
    </>
  );
}
