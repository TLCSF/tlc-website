const roles = {
  member_pending: "Pending member",
  member_active: "Active member",
  staff: "Staff",
  admin: "Administrator"
};

const waivers = {
  not_started: "Not started",
  started: "In progress",
  completed: "Completed",
  legacy_verified: "Existing waiver recognized",
  expired: "Expired",
  manual_review: "Under review"
};

function labelFor(labels: Record<string, string>, status: string | null | undefined, fallback: string) {
  return status && Object.hasOwn(labels, status) ? labels[status] : fallback;
}

export function membershipRoleLabel(role?: string | null) {
  return labelFor(roles, role, "Status unavailable");
}

export function waiverStatusLabel(waiver?: string | null) {
  return labelFor(waivers, waiver, "Status unavailable");
}
