import { defineConfig } from 'drizzle-kit';

export default defineConfig({
    dialect: 'postgresql',
    schema: './server/db/schema.ts',
    out: './server/db/migrations',
    dbCredentials: {
        url:
            process.env.DATABASE_URL ??
            'postgres://retro:retro_dev@localhost:5433/retrolabs_dev',
    },
});
