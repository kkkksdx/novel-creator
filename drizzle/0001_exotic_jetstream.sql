CREATE TABLE `review_findings` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`chapter_node_id` text NOT NULL,
	`category` text NOT NULL,
	`severity` text NOT NULL,
	`quote` text DEFAULT '' NOT NULL,
	`issue` text NOT NULL,
	`suggestion` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`chapter_node_id`) REFERENCES `outline_nodes`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `review_findings_chapter_idx` ON `review_findings` (`chapter_node_id`,`status`);