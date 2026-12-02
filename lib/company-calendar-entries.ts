export type CalendarNote = {
  id: string;
  version: number;
  action: "created" | "updated" | "canceled" | "restored";
  status: "active" | "canceled";
  kind: "vacation" | "note";
  title: string;
  notes: string;
  startDate: string;
  endDate: string;
  /** Name supplied by the editor under the shared dashboard login. */
  author: string;
  changedAt: string;
};
