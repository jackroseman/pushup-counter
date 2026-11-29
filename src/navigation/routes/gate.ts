/** True once this phone has an open daily goal. */
export function openGoal(enrollments: { endedOn: string | null }[]): boolean {
  return enrollments.some((row) => row.endedOn === null);
}
