export function openGoal(enrollments: { endedOn: string | null }[]): boolean {
  return enrollments.some((row) => row.endedOn === null);
}
