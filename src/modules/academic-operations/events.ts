/**
 * Integration point for notifications. No notification infrastructure exists yet, so schedule changes are
 * published in-process after they commit; a future notifier subscribes here without touching the services.
 */
export type ScheduleEventType =
  | "LECTURE_RESCHEDULED"
  | "LECTURE_CANCELLED"
  | "LECTURE_REASSIGNED"
  | "EXTRA_CLASS_CREATED"
  | "REQUIRED_CLASS_ADDED"
  | "TIMETABLE_PUBLISHED"
  | "SCHEDULE_SHIFTED"
  | "LECTURE_COMPLETED"
  | "LECTURE_RESTORED"
  | "LECTURE_ROOM_CHANGED";

export interface ScheduleEvent {
  type: ScheduleEventType;
  /** Lecture ids affected; empty for calendar-wide events. */
  lectureIds: string[];
  facultyIds: string[];
  sectionIds: string[];
  summary: string;
}

type Handler = (event: ScheduleEvent) => void;
const handlers = new Set<Handler>();

export function onScheduleEvent(handler: Handler): () => void {
  handlers.add(handler);
  return () => handlers.delete(handler);
}

/** Subscriber failures never affect the committed change. */
export function emitScheduleEvent(event: ScheduleEvent): void {
  for (const handler of handlers) {
    try {
      handler(event);
    } catch {
      // A broken subscriber must not break scheduling.
    }
  }
}
