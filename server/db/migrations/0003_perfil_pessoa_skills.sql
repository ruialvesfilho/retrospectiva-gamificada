CREATE TABLE person_skills (
	id text PRIMARY KEY,
	organization_id text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
	person_id text NOT NULL REFERENCES persons(id) ON DELETE CASCADE,
	kind text NOT NULL DEFAULT 'hard' CHECK (kind IN ('hard', 'soft')),
	name text NOT NULL,
	level integer NOT NULL CHECK (level BETWEEN 1 AND 3),
	created_at timestamptz NOT NULL DEFAULT now(),
	updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX person_skills_unique_name_idx ON person_skills (organization_id, person_id, kind, (lower(name)));
--> statement-breakpoint
CREATE INDEX person_skills_person_idx ON person_skills (organization_id, person_id, kind);
