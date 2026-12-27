import type {
  BpmAssigneeRule,
  BpmEmptyAssigneeStrategy,
  OrgDirectoryDepartment,
  OrgDirectoryProfile,
  OrgDirectorySnapshot,
} from "@/lib/bpm/types";

export type ResolvedAssigneeResult = {
  assigneeIds: string[];
  skipped: boolean;
  fallbackUsed: boolean;
  reason?: string;
};

export type ResolveAssigneesOptions = {
  rule?: BpmAssigneeRule;
  creatorId: string;
  directory: OrgDirectorySnapshot;
  allowSelf?: boolean;
  emptyStrategy?: BpmEmptyAssigneeStrategy;
  nodeName?: string;
};

function buildDepartmentMap(departments: OrgDirectoryDepartment[]) {
  const map = new Map<string, OrgDirectoryDepartment>();
  for (const dept of departments) {
    map.set(dept.id, dept);
  }
  return map;
}

function buildActiveProfileMap(profiles: OrgDirectoryProfile[]) {
  const map = new Map<string, OrgDirectoryProfile>();
  for (const profile of profiles) {
    map.set(profile.id, profile);
  }
  return map;
}

/**
 * 计算从根节点到目标组织节点的完整祖先链（含自身），顺序为：[根, ..., 目标节点]。
 * 自动防环。
 */
export function getDepartmentAncestorChain(
  departments: OrgDirectoryDepartment[],
  departmentId: string | null,
): OrgDirectoryDepartment[] {
  if (!departmentId) {
    return [];
  }

  const byId = buildDepartmentMap(departments);
  const chain: OrgDirectoryDepartment[] = [];
  const visited = new Set<string>();
  let currentId: string | null = departmentId;

  while (currentId && !visited.has(currentId)) {
    const node = byId.get(currentId);
    if (!node) {
      break;
    }
    visited.add(currentId);
    chain.push(node);
    currentId = node.parentId;
  }

  chain.reverse();
  return chain;
}

/**
 * 提取路径中属于「部门」层级的有序链条（过滤掉顶层的 company 机构节点，保留其下的 1..N 级部门）。
 * 如果整条链上都是 company，则退化为完整链条以便仍可定位层级。
 */
export function getDepartmentDepthChain(
  departments: OrgDirectoryDepartment[],
  departmentId: string | null,
): OrgDirectoryDepartment[] {
  const ancestors = getDepartmentAncestorChain(departments, departmentId);
  if (ancestors.length === 0) {
    return [];
  }

  // 跳过开头的 company 节点，使根公司直属部门的 depth = 1
  let firstDepartmentIndex = 0;
  while (
    firstDepartmentIndex < ancestors.length &&
    ancestors[firstDepartmentIndex].orgType === "company"
  ) {
    firstDepartmentIndex += 1;
  }

  if (firstDepartmentIndex >= ancestors.length) {
    return ancestors;
  }

  return ancestors.slice(firstDepartmentIndex);
}

function dedupeActiveIds(
  candidateIds: (string | null | undefined)[],
  activeProfiles: Map<string, OrgDirectoryProfile>,
  creatorId: string,
  allowSelf: boolean,
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const rawId of candidateIds) {
    if (!rawId) {
      continue;
    }
    if (!activeProfiles.has(rawId)) {
      continue;
    }
    if (!allowSelf && rawId === creatorId) {
      continue;
    }
    if (seen.has(rawId)) {
      continue;
    }
    seen.add(rawId);
    result.push(rawId);
  }

  return result;
}

function resolveRawCandidates(
  rule: BpmAssigneeRule,
  creator: OrgDirectoryProfile | undefined,
  directory: OrgDirectorySnapshot,
  activeProfiles: Map<string, OrgDirectoryProfile>,
): string[] {
  switch (rule.type) {
    case "direct_manager": {
      const candidates: string[] = [];
      if (creator?.directManagerId) {
        candidates.push(creator.directManagerId);
      } else if (rule.fallbackToCurrentDepartmentLeader !== false && creator?.departmentId) {
        const deptMap = buildDepartmentMap(directory.departments);
        const dept = deptMap.get(creator.departmentId);
        if (dept?.managerId) {
          candidates.push(dept.managerId);
        }
      }
      return candidates;
    }

    case "current_department_leader": {
      if (!creator?.departmentId) {
        return [];
      }
      const deptMap = buildDepartmentMap(directory.departments);
      const dept = deptMap.get(creator.departmentId);
      return dept?.managerId ? [dept.managerId] : [];
    }

    case "department_leader_by_depth": {
      if (!creator?.departmentId) {
        return [];
      }
      const depth = Math.max(1, Math.floor(rule.targetDepth || 1));
      const depthChain = getDepartmentDepthChain(directory.departments, creator.departmentId);
      const targetDepartment = depthChain[depth - 1];
      return targetDepartment?.managerId ? [targetDepartment.managerId] : [];
    }

    case "reporting_chain": {
      if (!creator) {
        return [];
      }
      const candidates: string[] = [];
      const visitedProfiles = new Set<string>([creator.id]);
      const stopAtDepth = Math.max(1, Math.floor(rule.stopAtDepth ?? 1));

      // 1. 若配置包含直属领导，先沿直属领导汇报线或从直属领导起步
      if (rule.includeDirectManager !== false && creator.directManagerId) {
        let cursorId: string | null = creator.directManagerId;
        while (cursorId && !visitedProfiles.has(cursorId)) {
          visitedProfiles.add(cursorId);
          const managerProfile = activeProfiles.get(cursorId);
          if (!managerProfile) {
            break;
          }
          candidates.push(managerProfile.id);

          // 若该直属领导已是目标深度部门的负责人，可停止向上追溯直属汇报线
          if (creator.departmentId) {
            const depthChain = getDepartmentDepthChain(directory.departments, creator.departmentId);
            const stopDept = depthChain[stopAtDepth - 1];
            if (stopDept?.managerId === managerProfile.id) {
              return candidates;
            }
          }
          cursorId = managerProfile.directManagerId;
        }
      }

      // 2. 沿组织树从发起人所在部门逐级向上收集负责人，直到 stopAtDepth
      if (creator.departmentId) {
        const depthChain = getDepartmentDepthChain(directory.departments, creator.departmentId);
        const startIndex = depthChain.length - 1;
        const endIndex = Math.max(0, Math.min(startIndex, stopAtDepth - 1));
        for (let idx = startIndex; idx >= endIndex; idx -= 1) {
          const managerId = depthChain[idx]?.managerId;
          if (managerId) {
            candidates.push(managerId);
          }
        }
      }

      return candidates;
    }

    case "position": {
      if (!rule.positionId) {
        return [];
      }
      return directory.profiles
        .filter((profile) => profile.positionIds.includes(rule.positionId))
        .map((profile) => profile.id);
    }

    case "role_line": {
      if (!rule.roleKey) {
        return [];
      }
      const matched = directory.profiles
        .filter((profile) => profile.roleKeys.includes(rule.roleKey))
        .map((profile) => profile.id);
      if (rule.selectionMode === "first") {
        return matched.slice(0, 1);
      }
      return matched;
    }

    case "specific_users": {
      return rule.profileIds ?? [];
    }
  }
}

export function resolveAssignees(options: ResolveAssigneesOptions): ResolvedAssigneeResult {
  const {
    rule,
    creatorId,
    directory,
    allowSelf = false,
    emptyStrategy = "error",
    nodeName = "审批节点",
  } = options;

  const activeProfiles = buildActiveProfileMap(directory.profiles);
  const creator = activeProfiles.get(creatorId);

  if (!rule) {
    if (emptyStrategy === "auto_skip") {
      return { assigneeIds: [], skipped: true, fallbackUsed: false, reason: `${nodeName} 未配置处理人规则，已自动跳过` };
    }
    throw new Error(`节点「${nodeName}」未配置处理人规则`);
  }

  let rawCandidates = resolveRawCandidates(rule, creator, directory, activeProfiles);
  let resolved = dedupeActiveIds(rawCandidates, activeProfiles, creatorId, allowSelf);

  // role_line selectionMode === 'first' 时，如果首位正好被 allowSelf 排除了，继续在角色线里找下一位可用人
  if (resolved.length === 0 && rule.type === "role_line" && rule.selectionMode === "first") {
    rawCandidates = directory.profiles
      .filter((profile) => profile.roleKeys.includes(rule.roleKey))
      .map((profile) => profile.id);
    resolved = dedupeActiveIds(rawCandidates, activeProfiles, creatorId, allowSelf).slice(0, 1);
  }

  if (resolved.length > 0) {
    return {
      assigneeIds: resolved,
      skipped: false,
      fallbackUsed: false,
    };
  }

  if (emptyStrategy === "fallback_admin") {
    const adminCandidates = directory.profiles
      .filter((profile) => profile.roleKeys.includes("admin"))
      .map((profile) => profile.id);
    const fallbackAdmins = dedupeActiveIds(adminCandidates, activeProfiles, creatorId, allowSelf).slice(0, 1);
    if (fallbackAdmins.length > 0) {
      return {
        assigneeIds: fallbackAdmins,
        skipped: false,
        fallbackUsed: true,
        reason: `节点「${nodeName}」未匹配到指定处理人，已自动回退给行政/管理员`,
      };
    }
  }

  if (emptyStrategy === "auto_skip") {
    return {
      assigneeIds: [],
      skipped: true,
      fallbackUsed: false,
      reason: `节点「${nodeName}」未匹配到可用处理人，已按策略自动跳过`,
    };
  }

  throw new Error(`节点「${nodeName}」未解析到可用处理人，请检查组织树、岗位或角色线配置`);
}
