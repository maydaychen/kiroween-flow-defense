/** Zero-dependency predicates shared by the grid-flow and side-scroll-2d blueprint validators. */

export function isRecord(v) {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function isNonEmptyString(v) {
  return typeof v === "string" && v.trim().length > 0;
}

export function isFiniteNum(v) {
  return typeof v === "number" && Number.isFinite(v);
}

export function isIntInRange(v, min, max) {
  return typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
}

export function validateResources(res, push) {
  if (
    !isRecord(res) ||
    !isNonEmptyString(res.budgetLabel) ||
    !isNonEmptyString(res.integrityLabel) ||
    !isFiniteNum(res.startingBudget) || res.startingBudget < 0 ||
    !isIntInRange(res.maxIntegrity, 1, 10000)
  ) {
    push("INVALID_RESOURCES", "resources", "resources must define labels, startingBudget >= 0, and maxIntegrity >= 1.");
  }
}
