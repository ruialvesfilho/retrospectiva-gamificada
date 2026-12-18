CREATE TABLE person_points (
        id text PRIMARY KEY,
        organization_id text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        person_id text NOT NULL REFERENCES persons(id) ON DELETE CASCADE,
        kind text NOT NULL DEFAULT 'strength' CHECK (kind IN ('strength', 'attention')),
        title text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX person_points_unique_title_idx ON person_points (organization_id, person_id, kind, (lower(title)));
--> statement-breakpoint
CREATE INDEX person_points_person_idx ON person_points (organization_id, person_id, kind);
