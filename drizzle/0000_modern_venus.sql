CREATE TABLE `collection_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`completed_at` text NOT NULL,
	`accepted` integer NOT NULL,
	`sources` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`source` text NOT NULL,
	`source_job_id` text NOT NULL,
	`company` text NOT NULL,
	`title` text NOT NULL,
	`region` text NOT NULL,
	`category` text NOT NULL,
	`employment` text NOT NULL,
	`experience` text NOT NULL,
	`uncertain` integer DEFAULT false NOT NULL,
	`deadline_at` text,
	`closed` integer DEFAULT false NOT NULL,
	`first_seen_at` text NOT NULL,
	`last_seen_at` text NOT NULL,
	`data` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `jobs_open_idx` ON `jobs` (`closed`,`uncertain`);--> statement-breakpoint
CREATE INDEX `jobs_source_idx` ON `jobs` (`source`);--> statement-breakpoint
CREATE TABLE `source_states` (
	`source` text PRIMARY KEY NOT NULL,
	`status` text NOT NULL,
	`message` text NOT NULL,
	`last_attempt_at` text,
	`last_success_at` text,
	`scanned` integer DEFAULT 0 NOT NULL,
	`accepted` integer DEFAULT 0 NOT NULL
);
