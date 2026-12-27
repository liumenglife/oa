export type OrgNodeType = "company" | "department";

export type OrgDepartmentInput = {
  id: string;
  name: string;
  orgType?: OrgNodeType;
  parentId: string | null;
  managerId: string | null;
  sortOrder?: number;
};

export type OrgTreeNode<T extends OrgDepartmentInput = OrgDepartmentInput> = T & {
  orgType: OrgNodeType;
  sortOrder: number;
  depth: number;
  pathNames: string[];
  pathLabel: string;
  children: OrgTreeNode<T>[];
};

function compareOrgNodes(a: OrgDepartmentInput, b: OrgDepartmentInput) {
  const sortDiff = (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
  if (sortDiff !== 0) {
    return sortDiff;
  }
  return a.name.localeCompare(b.name, "zh-Hans-CN");
}

export function buildOrgTree<T extends OrgDepartmentInput>(departments: T[]): OrgTreeNode<T>[] {
  const byId = new Map<string, T>();
  for (const dept of departments) {
    byId.set(dept.id, dept);
  }

  const childrenMap = new Map<string | null, T[]>();
  for (const dept of departments) {
    const parentKey = dept.parentId && byId.has(dept.parentId) && dept.parentId !== dept.id ? dept.parentId : null;
    const list = childrenMap.get(parentKey) ?? [];
    list.push(dept);
    childrenMap.set(parentKey, list);
  }

  for (const list of childrenMap.values()) {
    list.sort(compareOrgNodes);
  }

  const buildBranch = (parentId: string | null, depth: number, ancestorNames: string[], visited: Set<string>): OrgTreeNode<T>[] => {
    const items = childrenMap.get(parentId) ?? [];
    const result: OrgTreeNode<T>[] = [];

    for (const item of items) {
      if (visited.has(item.id)) {
        continue;
      }
      const nextVisited = new Set(visited);
      nextVisited.add(item.id);
      const pathNames = [...ancestorNames, item.name];
      result.push({
        ...item,
        orgType: item.orgType ?? "department",
        sortOrder: item.sortOrder ?? 0,
        depth,
        pathNames,
        pathLabel: pathNames.join(" / "),
        children: buildBranch(item.id, depth + 1, pathNames, nextVisited),
      });
    }

    return result;
  };

  return buildBranch(null, 0, [], new Set<string>());
}

export function flattenOrgTree<T extends OrgDepartmentInput>(roots: OrgTreeNode<T>[]): OrgTreeNode<T>[] {
  const output: OrgTreeNode<T>[] = [];
  const walk = (nodes: OrgTreeNode<T>[]) => {
    for (const node of nodes) {
      output.push(node);
      walk(node.children);
    }
  };
  walk(roots);
  return output;
}

export function collectDescendantIds(departments: Pick<OrgDepartmentInput, "id" | "parentId">[], rootId: string): Set<string> {
  const childrenByParent = new Map<string, string[]>();
  for (const dept of departments) {
    if (!dept.parentId) {
      continue;
    }
    const list = childrenByParent.get(dept.parentId) ?? [];
    list.push(dept.id);
    childrenByParent.set(dept.parentId, list);
  }

  const descendants = new Set<string>();
  const stack = [...(childrenByParent.get(rootId) ?? [])];
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (descendants.has(current)) {
      continue;
    }
    descendants.add(current);
    const children = childrenByParent.get(current);
    if (children) {
      stack.push(...children);
    }
  }

  return descendants;
}

export const orgNodeTypeLabels: Record<OrgNodeType, string> = {
  company: "机构/公司",
  department: "部门",
};
