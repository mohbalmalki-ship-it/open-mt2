import DatabaseManager from '@/core/infra/database/DatabaseManager';
import { RowDataPacket } from 'mysql2';

/**
 * Creates the schema on an empty database, and does nothing otherwise.
 *
 * `npm run migrate` drops and recreates both databases, which is right for a
 * development box and wrong for a server with players. This entry point is
 * for deployments: run it before the servers start (the production compose
 * file runs it as a one-shot service). It is safe to run on every restart.
 *
 *     node dist/core/infra/database/initDatabase.js
 */

const RETRIES = 30;
const RETRY_DELAY_MS = 2000;

const logger = console;

const databaseManager = new DatabaseManager({
    logger: logger as any,
    config: {
        DB_HOST: process.env.DB_HOST!,
        DB_DATABASE_NAME: undefined,
        DB_ROOT_PASSWORD: process.env.DB_ROOT_PASSWORD!,
        DB_USER: process.env.DB_USER!,
        DB_PORT: process.env.DB_PORT!,
    } as any,
});

async function waitForDatabase() {
    for (let attempt = 1; attempt <= RETRIES; attempt++) {
        try {
            await databaseManager.getConnection().query('SELECT 1');
            return;
        } catch (error) {
            logger.info(
                `[initDatabase] database not ready (attempt ${attempt}/${RETRIES}): ${(error as Error).message}`,
            );
            await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
        }
    }
    throw new Error('database did not become ready');
}

async function isInitialized(): Promise<boolean> {
    const [rows] = await databaseManager.getConnection().query<RowDataPacket[]>(
        `SELECT COUNT(*) AS count FROM information_schema.tables
             WHERE table_schema IN ('auth', 'game') AND table_name IN ('account', 'player')`,
    );
    return Number(rows[0].count) > 0;
}

async function main() {
    await waitForDatabase();

    if (await isInitialized()) {
        logger.info('[initDatabase] schema already present, nothing to do');
        return;
    }

    if (!process.env.SEED_ADMIN_PASSWORD || process.env.SEED_ADMIN_PASSWORD === 'admin') {
        throw new Error('refusing to create the admin account without a strong SEED_ADMIN_PASSWORD');
    }

    logger.info('[initDatabase] empty database, creating the schema');
    await databaseManager.executeScripts();
    logger.info('[initDatabase] done');
}

main()
    .then(() => databaseManager.close())
    .then(() => process.exit(0))
    .catch(async (error) => {
        logger.error('[initDatabase] failed', error);
        await databaseManager.close().catch(() => undefined);
        process.exit(1);
    });
