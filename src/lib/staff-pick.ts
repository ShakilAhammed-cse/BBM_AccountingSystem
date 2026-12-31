// Whose reports the performance pages show.
type Person = {id: string; job_title: string; calls: number};
export const isCallAgent = (p: Person) => Number(p.calls) > 0 || /কল|এজেন্ট|call|agent/i.test(p.job_title);

/** The chosen people. Nobody chosen yet means the call agents; a choice that matches nobody means everyone. */
export function shownStaff<T extends Person>(rows: T[], chosen: string[] | null): T[] {
  const some = rows.filter(r => (chosen ? chosen.includes(r.id) : isCallAgent(r)));
  return some.length ? some : rows;
}
