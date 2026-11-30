const transitions: Record<string, readonly string[]> = {
  SUBMITTED: [],
  CLUSTERED: ["TEAM_ASSIGNED"],
  TEAM_ASSIGNED: ["RESCUE_IN_PROGRESS"],
  RESCUE_IN_PROGRESS: ["RESCUED"],
  RESCUED: ["CLOSED"],
  CLOSED: [],
};

export function nextRescueStatuses(status: string): readonly string[] {
  return transitions[status] ?? [];
}
