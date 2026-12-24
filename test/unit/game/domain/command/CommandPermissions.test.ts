import { expect } from 'chai';
import createCommands from '@/game/domain/command/Commands';
import { COMMAND_GM_LEVELS, getRequiredGmLevel } from '@/game/domain/command/CommandPermissions';
import { GmLevelEnum } from '@/core/enum/GmLevelEnum';

describe('CommandPermissions', () => {
    const registered = [...createCommands().keys()];

    it('gives every registered command an explicit GM level', () => {
        // Deny by default keeps a forgotten command safe, but it also makes a
        // client-sent command (like /skillup) silently stop working for
        // players. Listing every command forces that decision to be made.
        const missing = registered.filter((name) => !COMMAND_GM_LEVELS.has(name));
        expect(missing).to.deep.equal([]);
    });

    it('lists no command that is not registered', () => {
        const stale = [...COMMAND_GM_LEVELS.keys()].filter((name) => !registered.includes(name));
        expect(stale).to.deep.equal([]);
    });

    it('requires IMPLEMENTOR for an unlisted command', () => {
        expect(getRequiredGmLevel('/not_a_command')).to.equal(GmLevelEnum.IMPLEMENTOR);
    });

    it('keeps the commands the stock client sends during play open to players', () => {
        for (const name of [
            '/skillup',
            '/stat',
            '/restart_here',
            '/restart_town',
            '/phase_select',
            '/logout',
            '/quit',
            '/user_horse_ride',
            '/setblockmode',
        ]) {
            expect(getRequiredGmLevel(name), name).to.equal(GmLevelEnum.PLAYER);
        }
    });

    it('keeps the commands that create value out of nothing away from players', () => {
        for (const name of ['/item', '/gold', '/exp', '/lvl', '/priv', '/invoke']) {
            expect(getRequiredGmLevel(name), name).to.be.greaterThan(GmLevelEnum.PLAYER);
        }
    });
});
