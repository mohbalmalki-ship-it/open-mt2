import bcrypt from 'bcryptjs';
import { Pool, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { SignupInput } from './SignupValidator';

// The auth server checks passwords with bcrypt.compare, which reads the cost
// from the hash, so new accounts can use a stronger cost than the seed.
export const BCRYPT_COST = 11;

export type SignupResult = { ok: true; accountId: number } | { ok: false; reason: 'taken' };

type StatusRow = RowDataPacket & { id: number };
type ExistsRow = RowDataPacket & { found: number };

export default class SignupService {
    private readonly pool: Pool;
    private defaultStatusId: number | null = null;

    constructor({ pool }: { pool: Pool }) {
        this.pool = pool;
    }

    /** Expects input that already passed validateSignup. */
    async createAccount(input: SignupInput): Promise<SignupResult> {
        if (await this.usernameExists(input.username)) {
            return { ok: false, reason: 'taken' };
        }

        const passwordHash = await bcrypt.hash(input.password, BCRYPT_COST);
        const accountStatusId = await this.getDefaultStatusId();

        try {
            const [result] = await this.pool.execute<ResultSetHeader>(
                `INSERT INTO auth.account (username, password, email, deleteCode, accountStatusId)
                 VALUES (?, ?, ?, ?, ?)`,
                [input.username, passwordHash, input.email, input.deleteCode, accountStatusId],
            );
            return { ok: true, accountId: result.insertId };
        } catch (error) {
            // Two sign-ups raced past the check above; the unique index caught it.
            if ((error as { code?: string }).code === 'ER_DUP_ENTRY') {
                return { ok: false, reason: 'taken' };
            }
            throw error;
        }
    }

    private async usernameExists(username: string): Promise<boolean> {
        const [rows] = await this.pool.query<ExistsRow[]>(
            'SELECT 1 AS found FROM auth.account WHERE username = ? LIMIT 1',
            [username],
        );
        return rows.length > 0;
    }

    private async getDefaultStatusId(): Promise<number> {
        if (this.defaultStatusId !== null) return this.defaultStatusId;

        const [rows] = await this.pool.query<StatusRow[]>(
            'SELECT id FROM auth.account_status WHERE allowLogin = TRUE ORDER BY id LIMIT 1',
        );
        if (rows.length === 0) {
            throw new Error('no account_status allows login; run the database setup first');
        }
        this.defaultStatusId = rows[0].id;
        return this.defaultStatusId;
    }
}
