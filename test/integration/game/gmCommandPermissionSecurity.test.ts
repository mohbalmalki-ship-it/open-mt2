import { expect } from 'chai';
import { GmLevelEnum } from '@/core/enum/GmLevelEnum';
import { PointsEnum } from '@/core/enum/PointsEnum';
import AttackHarness, { AttackSession } from '../../support/AttackSession';

/**
 * GM commands such as /gold used to run for any player. They now need the
 * account's GM level (auth.account.gmLevel), while the commands the stock
 * client sends during play (like /stat) stay open. Drives the real commands
 * through the chat channel against a real game server.
 *
 * Needs MySQL + Redis up (docker) and the game port free (stop `dev:game`).
 */
describe('Security — GM commands need a GM level', function () {
    this.timeout(60000);

    const PLAYER = 'gm_perm_player';
    const GM = 'gm_perm_gm';

    let harness: AttackHarness;
    let playerSession: AttackSession;
    let gmSession: AttackSession;

    before(async () => {
        harness = await new AttackHarness().start();
    });

    after(async () => {
        await playerSession?.close();
        await gmSession?.close();
        await harness?.stop();
    });

    it('ignores /gold from a player and answers it like an unknown command', async () => {
        playerSession = await harness.login({ username: PLAYER, gmLevel: GmLevelEnum.PLAYER, x: 958870, y: 272760 });
        const player = harness.findPlayer(PLAYER);
        const goldBefore = player.getPoint(PointsEnum.GOLD);

        playerSession.flush();
        playerSession.command('/gold 1000000');
        await playerSession.settle(800);

        expect(player.getPoint(PointsEnum.GOLD), 'no gold was created').to.equal(goldBefore);
        expect(playerSession.received().includes('Invalid command: /gold'), 'the reply hides the command').to.equal(
            true,
        );
    });

    it('still lets a player spend status points with /stat', async () => {
        const player = harness.findPlayer(PLAYER);
        const htBefore = player.getPoint(PointsEnum.HT);
        const pointsBefore = player.getPoint(PointsEnum.STATUS_POINTS);
        expect(pointsBefore, 'setup: the character has points to spend').to.be.greaterThan(0);

        playerSession.command('/stat ht');
        await playerSession.settle(800);

        expect(player.getPoint(PointsEnum.HT)).to.equal(htBefore + 1);
        expect(player.getPoint(PointsEnum.STATUS_POINTS)).to.equal(pointsBefore - 1);
    });

    it('runs /gold for a GM with enough authority', async () => {
        gmSession = await harness.login({ username: GM, gmLevel: GmLevelEnum.HIGH_WIZARD, x: 958900, y: 272790 });
        const gm = harness.findPlayer(GM);
        const goldBefore = gm.getPoint(PointsEnum.GOLD);

        gmSession.command('/gold 1000');
        await gmSession.settle(800);

        expect(gm.getPoint(PointsEnum.GOLD)).to.equal(goldBefore + 1000);
    });
});
