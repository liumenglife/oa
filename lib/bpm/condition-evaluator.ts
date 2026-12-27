import type {
  BpmConditionClause,
  BpmConditionExpression,
  BpmEvaluationContext,
  BpmGraphEdge,
} from "@/lib/bpm/types";

function readFieldValue(field: string, context: BpmEvaluationContext): unknown {
  const normalized = field.trim();
  if (!normalized) {
    return undefined;
  }

  if (normalized === "urgency") {
    return context.urgency;
  }
  if (normalized === "title") {
    return context.title;
  }

  const creator = context.directory.profiles.find((p) => p.id === context.creatorId);
  if (normalized === "creator.id") {
    return context.creatorId;
  }
  if (normalized === "creator.departmentId") {
    return creator?.departmentId ?? null;
  }
  if (normalized === "creator.departmentName") {
    const dept = context.directory.departments.find((d) => d.id === creator?.departmentId);
    return dept?.name ?? null;
  }
  if (normalized === "creator.roleKeys") {
    return creator?.roleKeys ?? [];
  }
  if (normalized === "creator.positionIds") {
    return creator?.positionIds ?? [];
  }

  if (normalized.startsWith("form.")) {
    const key = normalized.slice(5);
    return context.formData[key];
  }

  return context.formData[normalized];
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return null;
}

function isEmptyValue(value: unknown): boolean {
  if (value === null || value === undefined) {
    return true;
  }
  if (typeof value === "string") {
    return value.trim() === "";
  }
  if (Array.isArray(value)) {
    return value.length === 0;
  }
  return false;
}

function looseEquals(left: unknown, right: unknown): boolean {
  const leftNum = toFiniteNumber(left);
  const rightNum = toFiniteNumber(right);
  if (leftNum !== null && rightNum !== null) {
    return leftNum === rightNum;
  }
  if (typeof left === "boolean" || typeof right === "boolean") {
    return String(left) === String(right);
  }
  return String(left ?? "") === String(right ?? "");
}

export function evaluateConditionClause(
  clause: BpmConditionClause,
  context: BpmEvaluationContext,
): boolean {
  const actual = readFieldValue(clause.field, context);
  const expected = clause.value;

  switch (clause.operator) {
    case "is_empty":
      return isEmptyValue(actual);

    case "not_empty":
      return !isEmptyValue(actual);

    case "eq":
      return looseEquals(actual, expected);

    case "neq":
      return !looseEquals(actual, expected);

    case "gt": {
      const a = toFiniteNumber(actual);
      const b = toFiniteNumber(expected);
      return a !== null && b !== null && a > b;
    }

    case "gte": {
      const a = toFiniteNumber(actual);
      const b = toFiniteNumber(expected);
      return a !== null && b !== null && a >= b;
    }

    case "lt": {
      const a = toFiniteNumber(actual);
      const b = toFiniteNumber(expected);
      return a !== null && b !== null && a < b;
    }

    case "lte": {
      const a = toFiniteNumber(actual);
      const b = toFiniteNumber(expected);
      return a !== null && b !== null && a <= b;
    }

    case "in": {
      const list = Array.isArray(expected) ? expected : [expected];
      if (Array.isArray(actual)) {
        return actual.some((item) => list.some((candidate) => looseEquals(item, candidate)));
      }
      return list.some((candidate) => looseEquals(actual, candidate));
    }

    case "not_in": {
      const list = Array.isArray(expected) ? expected : [expected];
      if (Array.isArray(actual)) {
        return !actual.some((item) => list.some((candidate) => looseEquals(item, candidate)));
      }
      return !list.some((candidate) => looseEquals(actual, candidate));
    }

    case "contains": {
      if (Array.isArray(actual)) {
        return actual.some((item) => looseEquals(item, expected));
      }
      if (typeof actual === "string" && expected !== null && expected !== undefined) {
        return actual.includes(String(expected));
      }
      return false;
    }
  }
}

export function evaluateConditionExpression(
  expression: BpmConditionExpression | undefined,
  context: BpmEvaluationContext,
): boolean {
  if (!expression || expression.clauses.length === 0) {
    return true;
  }

  const logic = expression.logic ?? "and";
  if (logic === "or") {
    return expression.clauses.some((clause) => evaluateConditionClause(clause, context));
  }
  return expression.clauses.every((clause) => evaluateConditionClause(clause, context));
}

export function selectConditionOutgoingEdge(
  outgoingEdges: BpmGraphEdge[],
  context: BpmEvaluationContext,
): BpmGraphEdge | null {
  if (outgoingEdges.length === 0) {
    return null;
  }

  const ordered = [...outgoingEdges].sort((a, b) => {
    const aDefault = a.isDefault ? 1 : 0;
    const bDefault = b.isDefault ? 1 : 0;
    if (aDefault !== bDefault) {
      return aDefault - bDefault;
    }
    return (a.priority ?? 0) - (b.priority ?? 0);
  });

  const conditionalEdges = ordered.filter((edge) => !edge.isDefault);
  for (const edge of conditionalEdges) {
    if (evaluateConditionExpression(edge.condition, context)) {
      return edge;
    }
  }

  const defaultEdge = ordered.find((edge) => edge.isDefault);
  return defaultEdge ?? null;
}
