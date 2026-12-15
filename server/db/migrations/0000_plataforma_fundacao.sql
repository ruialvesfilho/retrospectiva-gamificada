CREATE TABLE "auth_identities" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"provider" text NOT NULL,
	"provider_subject" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cards" (
	"id" text PRIMARY KEY NOT NULL,
	"sala_id" text NOT NULL,
	"column_id" text NOT NULL,
	"cluster_id" text,
	"content" text NOT NULL,
	"author_email" text NOT NULL,
	"author_user_id" text,
	"author_name" text NOT NULL,
	"author_avatar" text DEFAULT 'terminal' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "clusters" (
	"id" text PRIMARY KEY NOT NULL,
	"sala_id" text NOT NULL,
	"column_id" text NOT NULL,
	"title" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_by" text NOT NULL,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invitations" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"squad_id" text,
	"email" text NOT NULL,
	"organization_role" text DEFAULT 'member' NOT NULL,
	"squad_role" text,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"accepted_by_user_id" text,
	"created_by_user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "kudos" (
	"id" text PRIMARY KEY NOT NULL,
	"sala_id" text NOT NULL,
	"from_email" text NOT NULL,
	"from_name" text NOT NULL,
	"to_email" text NOT NULL,
	"to_name" text NOT NULL,
	"badge" text NOT NULL,
	"message" text NOT NULL,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "organization_memberships" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"user_id" text NOT NULL,
	"role" text DEFAULT 'member' NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	"left_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "organizations" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"allowed_email_domains" text[] DEFAULT '{}'::text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "organizations_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "participantes" (
	"id" text PRIMARY KEY NOT NULL,
	"sala_id" text NOT NULL,
	"user_id" text,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"avatar" text DEFAULT 'terminal' NOT NULL,
	"connected" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'idle' NOT NULL,
	"battery" integer DEFAULT 80 NOT NULL,
	"commit_message" text DEFAULT '' NOT NULL,
	"cluster_moves_count" integer DEFAULT 0 NOT NULL,
	"joined_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "plano_acao" (
	"id" text PRIMARY KEY NOT NULL,
	"sala_id" text NOT NULL,
	"linked_card_id" text,
	"linked_cluster_id" text,
	"topic_label" text,
	"title" text NOT NULL,
	"acceptance_criteria" text DEFAULT '' NOT NULL,
	"due_date" text DEFAULT '' NOT NULL,
	"assignees_json" text DEFAULT '[]' NOT NULL,
	"completed" integer DEFAULT 0 NOT NULL,
	"created_by" text NOT NULL,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "power_ups" (
	"id" text PRIMARY KEY NOT NULL,
	"sala_id" text NOT NULL,
	"name" text NOT NULL,
	"triggered_by" text NOT NULL,
	"effect" text NOT NULL,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "roti_votos" (
	"id" text PRIMARY KEY NOT NULL,
	"sala_id" text NOT NULL,
	"participante_email" text NOT NULL,
	"score" integer NOT NULL,
	"comment" text DEFAULT '' NOT NULL,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "salas" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text,
	"squad_id" text,
	"name" text NOT NULL,
	"theme" text DEFAULT 'deploy' NOT NULL,
	"stage" integer DEFAULT 1 NOT NULL,
	"facilitator_email" text NOT NULL,
	"facilitator_user_id" text,
	"previous_room_id" text,
	"streak_multiplier" double precision DEFAULT 1 NOT NULL,
	"streak_reason" text DEFAULT 'Sem sprint anterior vinculada' NOT NULL,
	"max_votes_per_user" integer DEFAULT 3 NOT NULL,
	"prep_minutes" integer DEFAULT 15 NOT NULL,
	"execution_minutes" integer DEFAULT 60 NOT NULL,
	"timer_remaining_sec" integer DEFAULT 3600 NOT NULL,
	"timer_running" integer DEFAULT 0 NOT NULL,
	"timer_updated_at" bigint DEFAULT 0 NOT NULL,
	"timer_started_at" bigint,
	"stage_started_at" bigint,
	"topic_timer_title" text,
	"topic_timer_remaining_sec" integer DEFAULT 480 NOT NULL,
	"topic_timer_running" integer DEFAULT 0 NOT NULL,
	"topic_timer_updated_at" bigint DEFAULT 0 NOT NULL,
	"active_topic_card_id" text,
	"active_topic_cluster_id" text,
	"boss_hp" integer DEFAULT 100 NOT NULL,
	"boss_max_hp" integer DEFAULT 100 NOT NULL,
	"boss_defeated" integer DEFAULT 0 NOT NULL,
	"power_up_damage" integer DEFAULT 0 NOT NULL,
	"xp_earned" integer DEFAULT 0 NOT NULL,
	"alert_sound_enabled" integer DEFAULT 1 NOT NULL,
	"alert_thresholds_json" text,
	"stage_budget_alerts_enabled" integer DEFAULT 1 NOT NULL,
	"stage_budget_alert_stage" integer DEFAULT 0 NOT NULL,
	"timer_alert_level" integer DEFAULT 0 NOT NULL,
	"topic_alert_level" integer DEFAULT 0 NOT NULL,
	"closed_at" text,
	"created_at" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "squad_members" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"squad_id" text NOT NULL,
	"user_id" text NOT NULL,
	"squad_role" text DEFAULT 'member' NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	"left_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "squads" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"avatar" text DEFAULT 'terminal' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "votos" (
	"id" text PRIMARY KEY NOT NULL,
	"sala_id" text NOT NULL,
	"target_type" text DEFAULT 'card' NOT NULL,
	"target_id" text NOT NULL,
	"participante_email" text NOT NULL,
	"created_at" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "auth_identities" ADD CONSTRAINT "auth_identities_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cards" ADD CONSTRAINT "cards_sala_id_salas_id_fk" FOREIGN KEY ("sala_id") REFERENCES "public"."salas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cards" ADD CONSTRAINT "cards_cluster_id_clusters_id_fk" FOREIGN KEY ("cluster_id") REFERENCES "public"."clusters"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clusters" ADD CONSTRAINT "clusters_sala_id_salas_id_fk" FOREIGN KEY ("sala_id") REFERENCES "public"."salas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_squad_id_squads_id_fk" FOREIGN KEY ("squad_id") REFERENCES "public"."squads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_accepted_by_user_id_users_id_fk" FOREIGN KEY ("accepted_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kudos" ADD CONSTRAINT "kudos_sala_id_salas_id_fk" FOREIGN KEY ("sala_id") REFERENCES "public"."salas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_memberships" ADD CONSTRAINT "organization_memberships_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_memberships" ADD CONSTRAINT "organization_memberships_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "participantes" ADD CONSTRAINT "participantes_sala_id_salas_id_fk" FOREIGN KEY ("sala_id") REFERENCES "public"."salas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plano_acao" ADD CONSTRAINT "plano_acao_sala_id_salas_id_fk" FOREIGN KEY ("sala_id") REFERENCES "public"."salas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "power_ups" ADD CONSTRAINT "power_ups_sala_id_salas_id_fk" FOREIGN KEY ("sala_id") REFERENCES "public"."salas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roti_votos" ADD CONSTRAINT "roti_votos_sala_id_salas_id_fk" FOREIGN KEY ("sala_id") REFERENCES "public"."salas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "squad_members" ADD CONSTRAINT "squad_members_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "squad_members" ADD CONSTRAINT "squad_members_squad_id_squads_id_fk" FOREIGN KEY ("squad_id") REFERENCES "public"."squads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "squad_members" ADD CONSTRAINT "squad_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "squads" ADD CONSTRAINT "squads_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "votos" ADD CONSTRAINT "votos_sala_id_salas_id_fk" FOREIGN KEY ("sala_id") REFERENCES "public"."salas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "auth_identities_provider_subject_unique" ON "auth_identities" USING btree ("provider","provider_subject");--> statement-breakpoint
CREATE INDEX "cards_sala_idx" ON "cards" USING btree ("sala_id");--> statement-breakpoint
CREATE UNIQUE INDEX "invitations_token_hash_unique" ON "invitations" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "invitations_org_email_idx" ON "invitations" USING btree ("organization_id","email");--> statement-breakpoint
CREATE UNIQUE INDEX "organization_memberships_org_user_unique" ON "organization_memberships" USING btree ("organization_id","user_id");--> statement-breakpoint
CREATE INDEX "organization_memberships_user_idx" ON "organization_memberships" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "participantes_sala_email_unique" ON "participantes" USING btree ("sala_id","email");--> statement-breakpoint
CREATE INDEX "participantes_sala_idx" ON "participantes" USING btree ("sala_id");--> statement-breakpoint
CREATE INDEX "participantes_user_idx" ON "participantes" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "plano_acao_sala_idx" ON "plano_acao" USING btree ("sala_id");--> statement-breakpoint
CREATE UNIQUE INDEX "roti_votos_sala_participant_unique" ON "roti_votos" USING btree ("sala_id","participante_email");--> statement-breakpoint
CREATE INDEX "salas_org_squad_created_idx" ON "salas" USING btree ("organization_id","squad_id","created_at");--> statement-breakpoint
CREATE INDEX "salas_facilitator_user_idx" ON "salas" USING btree ("facilitator_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "squad_members_squad_user_unique" ON "squad_members" USING btree ("squad_id","user_id");--> statement-breakpoint
CREATE INDEX "squad_members_user_idx" ON "squad_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "squads_org_idx" ON "squads" USING btree ("organization_id");--> statement-breakpoint
CREATE UNIQUE INDEX "votos_target_participant_unique" ON "votos" USING btree ("target_type","target_id","participante_email");--> statement-breakpoint
CREATE INDEX "votos_sala_email_idx" ON "votos" USING btree ("sala_id","participante_email");--> statement-breakpoint
CREATE INDEX "votos_sala_target_idx" ON "votos" USING btree ("sala_id","target_type","target_id");