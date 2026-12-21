const ALLOWED: Record<string, readonly string[]> = {
  OPEN: ['UNDER_REVIEW'],
  UNDER_REVIEW: ['RESOLVED', 'DISMISSED'],
  RESOLVED: [],
  DISMISSED: [],
};

export function canTransitionComplaint(from: string, to: string): boolean {
  return (ALLOWED[from] ?? []).includes(to);
}
