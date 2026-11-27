CREATE TYPE "public"."date_format" AS ENUM('DMY', 'MDY', 'YMD');--> statement-breakpoint
CREATE TYPE "public"."instructor_status" AS ENUM('ACTIVE', 'INACTIVE');--> statement-breakpoint
CREATE TYPE "public"."lesson_status" AS ENUM('DRAFT', 'SCHEDULED', 'COMPLETED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."notification_status" AS ENUM('SCHEDULED', 'SENDING', 'SENT', 'LOGGED', 'FAILED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."notification_type" AS ENUM('LESSON_ASSIGNED', 'FIRST_REMINDER', 'DEADLINE_REMINDER', 'OVERDUE_NOTICE', 'TOPIC_APPROVED', 'REVISION_REQUESTED', 'ACCOUNT_INVITE', 'PASSWORD_RESET', 'CUSTOM', 'TEST');--> statement-breakpoint
CREATE TYPE "public"."role" AS ENUM('ADMIN', 'INSTRUCTOR');--> statement-breakpoint
CREATE TYPE "public"."submission_event_type" AS ENUM('CREATED', 'SUBMITTED', 'RESUBMITTED', 'APPROVED', 'REVISION_REQUESTED', 'MARKED_OVERDUE', 'REASSIGNED', 'EDITED_BY_ADMIN');--> statement-breakpoint
CREATE TYPE "public"."submission_status" AS ENUM('PENDING', 'SUBMITTED', 'APPROVED', 'REVISION_REQUESTED', 'OVERDUE');--> statement-breakpoint
CREATE TYPE "public"."time_format" AS ENUM('24h', '12h');--> statement-breakpoint
CREATE TYPE "public"."token_purpose" AS ENUM('INVITE', 'RESET');--> statement-breakpoint
CREATE TABLE "activity_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_user_id" uuid,
	"entity_type" text NOT NULL,
	"entity_id" uuid,
	"action" text NOT NULL,
	"summary" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "auth_tokens" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"purpose" "token_purpose" NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "instructors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"full_name" text NOT NULL,
	"email" text NOT NULL,
	"specialization" text NOT NULL,
	"bio" text,
	"status" "instructor_status" DEFAULT 'ACTIVE' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lessons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"course_name" text,
	"student_group" text,
	"description" text,
	"instructor_id" uuid,
	"starts_at" timestamp with time zone NOT NULL,
	"topic_deadline" timestamp with time zone,
	"status" "lesson_status" DEFAULT 'DRAFT' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"type" "notification_type" NOT NULL,
	"status" "notification_status" DEFAULT 'SCHEDULED' NOT NULL,
	"instructor_id" uuid,
	"user_id" uuid,
	"lesson_id" uuid,
	"submission_id" uuid,
	"recipient_name" text NOT NULL,
	"recipient_email" text NOT NULL,
	"subject" text,
	"body_text" text,
	"custom_message" text,
	"action_url" text,
	"scheduled_for" timestamp with time zone NOT NULL,
	"pinned" boolean DEFAULT false NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_attempt_at" timestamp with time zone,
	"last_error" text,
	"sent_at" timestamp with time zone,
	"provider_message_id" text,
	"cancel_reason" text,
	"dedupe_key" text,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"academy_name" text DEFAULT 'Academy' NOT NULL,
	"academy_email" text DEFAULT '' NOT NULL,
	"academy_website" text DEFAULT '' NOT NULL,
	"time_zone" text DEFAULT 'Asia/Yerevan' NOT NULL,
	"date_format" date_format DEFAULT 'DMY' NOT NULL,
	"time_format" time_format DEFAULT '24h' NOT NULL,
	"default_deadline_days" integer DEFAULT 3 NOT NULL,
	"first_reminder_days" integer DEFAULT 3 NOT NULL,
	"deadline_reminder_hours" integer DEFAULT 24 NOT NULL,
	"send_overdue_notice" boolean DEFAULT true NOT NULL,
	"notify_on_assignment" boolean DEFAULT true NOT NULL,
	"notify_on_review" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "submission_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"submission_id" uuid NOT NULL,
	"type" "submission_event_type" NOT NULL,
	"actor_user_id" uuid,
	"comment" text,
	"version" integer DEFAULT 0 NOT NULL,
	"snapshot" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "submission_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"submission_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"label" text,
	"url" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "submission_subtopics" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"topic_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"title" text NOT NULL,
	"details" text
);
--> statement-breakpoint
CREATE TABLE "submission_topics" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"submission_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"title" text NOT NULL,
	"details" text
);
--> statement-breakpoint
CREATE TABLE "topic_submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lesson_id" uuid NOT NULL,
	"instructor_id" uuid,
	"status" "submission_status" DEFAULT 'PENDING' NOT NULL,
	"title" text,
	"description" text,
	"notes" text,
	"version" integer DEFAULT 0 NOT NULL,
	"submitted_at" timestamp with time zone,
	"reviewed_at" timestamp with time zone,
	"review_comment" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"name" text,
	"password_hash" text,
	"role" "role" NOT NULL,
	"instructor_id" uuid,
	"last_login_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "activity_log" ADD CONSTRAINT "activity_log_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth_tokens" ADD CONSTRAINT "auth_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_instructor_id_instructors_id_fk" FOREIGN KEY ("instructor_id") REFERENCES "public"."instructors"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_instructor_id_instructors_id_fk" FOREIGN KEY ("instructor_id") REFERENCES "public"."instructors"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_lesson_id_lessons_id_fk" FOREIGN KEY ("lesson_id") REFERENCES "public"."lessons"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_submission_id_topic_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."topic_submissions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submission_events" ADD CONSTRAINT "submission_events_submission_id_topic_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."topic_submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submission_events" ADD CONSTRAINT "submission_events_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submission_links" ADD CONSTRAINT "submission_links_submission_id_topic_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."topic_submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submission_subtopics" ADD CONSTRAINT "submission_subtopics_topic_id_submission_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."submission_topics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submission_topics" ADD CONSTRAINT "submission_topics_submission_id_topic_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."topic_submissions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topic_submissions" ADD CONSTRAINT "topic_submissions_lesson_id_lessons_id_fk" FOREIGN KEY ("lesson_id") REFERENCES "public"."lessons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topic_submissions" ADD CONSTRAINT "topic_submissions_instructor_id_instructors_id_fk" FOREIGN KEY ("instructor_id") REFERENCES "public"."instructors"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_instructor_id_instructors_id_fk" FOREIGN KEY ("instructor_id") REFERENCES "public"."instructors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activity_log_created_idx" ON "activity_log" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "auth_tokens_user_idx" ON "auth_tokens" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "instructors_email_unique" ON "instructors" USING btree (lower("email"));--> statement-breakpoint
CREATE INDEX "instructors_name_idx" ON "instructors" USING btree ("full_name");--> statement-breakpoint
CREATE INDEX "lessons_starts_at_idx" ON "lessons" USING btree ("starts_at");--> statement-breakpoint
CREATE INDEX "lessons_status_idx" ON "lessons" USING btree ("status");--> statement-breakpoint
CREATE INDEX "lessons_instructor_idx" ON "lessons" USING btree ("instructor_id");--> statement-breakpoint
CREATE UNIQUE INDEX "notifications_dedupe_unique" ON "notifications" USING btree ("dedupe_key");--> statement-breakpoint
CREATE INDEX "notifications_due_idx" ON "notifications" USING btree ("status","scheduled_for");--> statement-breakpoint
CREATE INDEX "notifications_lesson_idx" ON "notifications" USING btree ("lesson_id");--> statement-breakpoint
CREATE INDEX "notifications_instructor_idx" ON "notifications" USING btree ("instructor_id");--> statement-breakpoint
CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "submission_events_submission_idx" ON "submission_events" USING btree ("submission_id","created_at");--> statement-breakpoint
CREATE INDEX "submission_links_submission_idx" ON "submission_links" USING btree ("submission_id","position");--> statement-breakpoint
CREATE INDEX "submission_subtopics_topic_idx" ON "submission_subtopics" USING btree ("topic_id","position");--> statement-breakpoint
CREATE INDEX "submission_topics_submission_idx" ON "submission_topics" USING btree ("submission_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "topic_submissions_lesson_unique" ON "topic_submissions" USING btree ("lesson_id");--> statement-breakpoint
CREATE INDEX "topic_submissions_status_idx" ON "topic_submissions" USING btree ("status");--> statement-breakpoint
CREATE INDEX "topic_submissions_instructor_idx" ON "topic_submissions" USING btree ("instructor_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_unique" ON "users" USING btree (lower("email"));--> statement-breakpoint
CREATE UNIQUE INDEX "users_instructor_unique" ON "users" USING btree ("instructor_id");