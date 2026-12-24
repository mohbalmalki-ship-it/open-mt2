import { GmLevelEnum, isGmLevel } from '@/core/enum/GmLevelEnum';
import DatabaseManager from '@/core/infra/database/DatabaseManager';
import { RowDataPacket } from 'mysql2';

type DeleteCodeRow = RowDataPacket & { deleteCode: string };
type GmLevelRow = RowDataPacket & { gmLevel: number };

/**
 * Minimal game-side account repository: the game server only needs the
 * account's delete code to authorize character deletion, and its GM level to
 * authorize commands.
 */
export default class AccountRepository {
    private readonly databaseManager: DatabaseManager;

    constructor({ databaseManager }: { databaseManager: DatabaseManager }) {
        this.databaseManager = databaseManager;
    }

    async getDeleteCodeById(accountId: number): Promise<string | null> {
        const [accounts] = await this.databaseManager
            .getConnection()
            .query<DeleteCodeRow[]>(`SELECT deleteCode FROM auth.account WHERE id = ?;`, [accountId]);

        if (accounts.length === 0) {
            return null;
        }

        return accounts[0].deleteCode;
    }

    /**
     * Read fresh on every call, so a demotion takes effect on the next command.
     * An unknown account or an out-of-range value counts as PLAYER.
     */
    async getGmLevelById(accountId: number): Promise<GmLevelEnum> {
        const [accounts] = await this.databaseManager
            .getConnection()
            .query<GmLevelRow[]>(`SELECT gmLevel FROM auth.account WHERE id = ?;`, [accountId]);

        const gmLevel = accounts[0]?.gmLevel;

        return isGmLevel(gmLevel) ? gmLevel : GmLevelEnum.PLAYER;
    }
}
