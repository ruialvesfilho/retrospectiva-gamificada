CREATE TABLE "persons" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"squad_id" text NOT NULL,
	"user_id" text,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"badge_id" text,
	"job_title" text,
	"seniority" text,
	"primary_stack" text,
	"hire_date" date,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tribes" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"name" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "squads" ADD COLUMN "tribe_id" text;--> statement-breakpoint
ALTER TABLE "squads" ADD COLUMN "mission" text;--> statement-breakpoint
ALTER TABLE "squads" ADD COLUMN "status" text DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE "squads" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "persons" ADD CONSTRAINT "persons_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "persons" ADD CONSTRAINT "persons_squad_id_squads_id_fk" FOREIGN KEY ("squad_id") REFERENCES "public"."squads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "persons" ADD CONSTRAINT "persons_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tribes" ADD CONSTRAINT "tribes_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "persons_org_squad_idx" ON "persons" USING btree ("organization_id","squad_id");--> statement-breakpoint
CREATE UNIQUE INDEX "persons_org_email_unique" ON "persons" USING btree ("organization_id","email");--> statement-breakpoint
CREATE UNIQUE INDEX "persons_org_badge_unique" ON "persons" USING btree ("organization_id","badge_id") WHERE badge_id IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "persons_user_unique" ON "persons" USING btree ("user_id") WHERE user_id IS NOT NULL;--> statement-breakpoint
CREATE INDEX "tribes_org_idx" ON "tribes" USING btree ("organization_id");--> statement-breakpoint
ALTER TABLE "squads" ADD CONSTRAINT "squads_tribe_id_tribes_id_fk" FOREIGN KEY ("tribe_id") REFERENCES "public"."tribes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "squads_tribe_idx" ON "squads" USING btree ("tribe_id");--> statement-breakpoint
UPDATE "squads" SET "status" = 'archived' WHERE "archived_at" IS NOT NULL;
