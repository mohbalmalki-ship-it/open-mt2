import { RowDataPacket } from 'mysql2';

/**
 * Brings a database created by an older script.sql up to the current schema,
 * without dropping anything. Each step checks before it changes, so running
 * them on every start is safe. script.sql already contains the end result for
 * fresh installs; add a step here whenever you change an existing table there.
 */

export type Query = <T extends RowDataPacket[]>(sql: string, params?: unknown[]) => Promise<[T, unknown]>;
export type UpgradeLogger = { info(message: string): void; error(message: string): void };

type CountRow = RowDataPacket & { count: number };
type UsernameRow = RowDataPacket & { username: string };

async function columnExists(query: Query, schema: string, table: string, column: string): Promise<boolean> {
    const [rows] = await query<CountRow[]>(
        `SELECT COUNT(*) AS count FROM information_schema.columns
         WHERE table_schema = ? AND table_name = ? AND column_name = ?`,
        [schema, table, column],
    );
    return Number(rows[0].count) > 0;
}

async function uniqueIndexOn(query: Query, schema: string, table: string, column: string): Promise<boolean> {
    const [rows] = await query<CountRow[]>(
        `SELECT COUNT(*) AS count FROM information_schema.statistics
         WHERE table_schema = ? AND table_name = ? AND column_name = ? AND non_unique = 0`,
        [schema, table, column],
    );
    return Number(rows[0].count) > 0;
}

export async function addGmLevelColumn(query: Query, logger: UpgradeLogger) {
    if (await columnExists(query, 'auth', 'account', 'gmLevel')) return;

    await query(
        `ALTER TABLE auth.account ADD COLUMN gmLevel TINYINT UNSIGNED NOT NULL DEFAULT 0 AFTER accountStatusId`,
    );
    logger.info('[schemaUpgrades] added auth.account.gmLevel');
}

/**
 * Without it, two sign-ups can race into two accounts with the same name.
 * Existing duplicates are reported, not deleted: someone has to decide which
 * account keeps the name.
 */
export async function addUniqueUsername(query: Query, logger: UpgradeLogger) {
    if (await uniqueIndexOn(query, 'auth', 'account', 'username')) return;

    const [duplicates] = await query<UsernameRow[]>(
        `SELECT username FROM auth.account GROUP BY username HAVING COUNT(*) > 1 LIMIT 10`,
    );
    if (duplicates.length > 0) {
        logger.error(
            `[schemaUpgrades] cannot make usernames unique, duplicates exist: ${duplicates
                .map((row) => row.username)
                .join(', ')}. Rename or remove them, then restart.`,
        );
        return;
    }

    await query(`ALTER TABLE auth.account ADD UNIQUE KEY uq_account_username (username)`);
    logger.info('[schemaUpgrades] added a unique index on auth.account.username');
}

export const UPGRADES = [addGmLevelColumn, addUniqueUsername];

export const WEB_DB_USER = 'web';

/**
 * The sign-up page's database user: it can look up and add accounts and read
 * account statuses, nothing else. It cannot update or delete accounts, grant
 * GM levels to existing ones, or touch the game database. Run on every start,
 * so a changed WEB_DB_PASSWORD takes effect at the next restart.
 */
export async function ensureWebUser(query: Query, logger: UpgradeLogger, password: string) {
    await query(`CREATE USER IF NOT EXISTS ?@'%' IDENTIFIED BY ?`, [WEB_DB_USER, password]);
    await query(`ALTER USER ?@'%' IDENTIFIED BY ?`, [WEB_DB_USER, password]);
    await query(`GRANT SELECT, INSERT ON auth.account TO ?@'%'`, [WEB_DB_USER]);
    await query(`GRANT SELECT ON auth.account_status TO ?@'%'`, [WEB_DB_USER]);
    logger.info(`[schemaUpgrades] database user '${WEB_DB_USER}' ready (SELECT, INSERT on auth.account)`);
}

export async function runSchemaUpgrades(query: Query, logger: UpgradeLogger) {
    for (const upgrade of UPGRADES) {
        await upgrade(query, logger);
    }
}
