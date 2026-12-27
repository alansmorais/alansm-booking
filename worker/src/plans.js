// Plan tiers and per-tier limits. Unknown plan ids (custom/legacy contracts) are never limited.
export const TIER_LIMITS = Object.freeze({
  solo: Object.freeze({ professionals: 1 }),
  studio: Object.freeze({ professionals: 5 }),
  clinic: Object.freeze({ professionals: 15 })
});

// Trials get Studio-level capacity so owners can evaluate the product properly.
const TRIAL_LIMIT = TIER_LIMITS.studio.professionals;

export function tierFromPlanId(planId) {
  const id = typeof planId === "string" ? planId.trim().toLowerCase() : "";
  if (!id) return null;
  if (id.startsWith("founder")) return "solo";
  if (/^solo(-|$)/.test(id)) return "solo";
  if (/^studio(-|$)/.test(id)) return "studio";
  if (/^clinic(-|$)/.test(id)) return "clinic";
  return null;
}

/** Max active professionals for a tenant document, or null when unlimited. */
export function professionalLimit(tenant = {}) {
  const status = typeof tenant.subscriptionStatus === "string" ? tenant.subscriptionStatus : "";
  if (status === "trialing") return TRIAL_LIMIT;
  const tier = tierFromPlanId(tenant.planId);
  return tier ? TIER_LIMITS[tier].professionals : null;
}
