CREATE TABLE `embeddings` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`ref_type` text NOT NULL,
	`ref_id` text NOT NULL,
	`chunk_index` integer DEFAULT 0 NOT NULL,
	`text` text NOT NULL,
	`vector` blob NOT NULL,
	`dims` integer NOT NULL,
	`model` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `embeddings_project_ref_idx` ON `embeddings` (`project_id`,`ref_type`,`ref_id`);--> statement-breakpoint
CREATE INDEX `embeddings_project_model_idx` ON `embeddings` (`project_id`,`model`);