import { sqliteTable, text, integer, index } from "drizzle-orm/sqlite-core";
export const jobs = sqliteTable("jobs", {
  id: text("id").primaryKey(), source: text("source").notNull(), sourceJobId: text("source_job_id").notNull(),
  company: text("company").notNull(), title: text("title").notNull(), region: text("region").notNull(),
  category: text("category").notNull(), employment: text("employment").notNull(), experience: text("experience").notNull(),
  uncertain: integer("uncertain", { mode: "boolean" }).notNull().default(false), deadlineAt: text("deadline_at"),
  closed: integer("closed", { mode: "boolean" }).notNull().default(false), firstSeenAt: text("first_seen_at").notNull(),
  lastSeenAt: text("last_seen_at").notNull(), data: text("data").notNull(),
}, t => [index("jobs_open_idx").on(t.closed,t.uncertain),index("jobs_source_idx").on(t.source)]);
export const sourceStates = sqliteTable("source_states", {
  source: text("source").primaryKey(), status: text("status").notNull(), message: text("message").notNull(),
  lastAttemptAt: text("last_attempt_at"), lastSuccessAt: text("last_success_at"),
  scanned: integer("scanned").notNull().default(0), accepted: integer("accepted").notNull().default(0),
});
export const collectionRuns = sqliteTable("collection_runs", {
  id: text("id").primaryKey(), completedAt: text("completed_at").notNull(), accepted: integer("accepted").notNull(), sources: text("sources").notNull(),
});
