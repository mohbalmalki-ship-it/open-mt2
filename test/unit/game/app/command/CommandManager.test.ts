import { expect } from 'chai';
import sinon from 'sinon';
import CommandManager from '@/game/app/command/CommandManager';
import { ChatMessageTypeEnum } from '@/core/enum/ChatMessageTypeEnum';
import { GmLevelEnum } from '@/core/enum/GmLevelEnum';

// Real names from CommandPermissions: /stat is PLAYER, /goto LOW_WIZARD,
// /gold HIGH_WIZARD. /secret is not listed, so it needs IMPLEMENTOR.
function makeCommand(name: string) {
    return class {
        private readonly args: Array<string>;
        constructor({ args }: { args: Array<string> }) {
            this.args = args;
        }
        getArgs() {
            return this.args;
        }
        static getName = () => name;
        static getDescription = () => `${name} description`;
        static getExample = () => `${name} example`;
    };
}

describe('CommandManager', () => {
    let commandManager: CommandManager;
    let loggerStub;
    let playerStub;
    let accountRepositoryStub;
    let handlers: Record<string, { execute: sinon.SinonStub }>;

    function build(container: Record<string, any> = {}) {
        handlers = {};
        const commands = new Map();
        for (const name of ['/stat', '/goto', '/gold', '/secret']) {
            handlers[name] = { execute: sinon.stub().resolves() };
            commands.set(name, { command: makeCommand(name), createHandler: () => handlers[name] });
        }
        commandManager = new CommandManager({
            logger: loggerStub,
            commands,
            accountRepository: accountRepositoryStub,
            ...container,
        });
    }

    function helpLines(): string[] {
        return playerStub.chat.getCalls().map((call) => call.args[0].message);
    }

    beforeEach(() => {
        loggerStub = { info: sinon.stub(), error: sinon.stub() };
        playerStub = {
            chat: sinon.stub(),
            getName: sinon.stub().returns('tester'),
            getAccountId: sinon.stub().returns(42),
        };
        accountRepositoryStub = { getGmLevelById: sinon.stub().resolves(GmLevelEnum.PLAYER) };
        build();
    });

    afterEach(() => sinon.restore());

    describe('/help', () => {
        it('lists only the commands a player may run', async () => {
            await commandManager.execute({ message: '/help', player: playerStub });

            expect(helpLines()).to.have.length(1);
            expect(helpLines()[0]).to.equal(
                'Command: /stat - Description: /stat description - Example: /stat example ',
            );
            expect(playerStub.chat.firstCall.args[0].messageType).to.equal(ChatMessageTypeEnum.INFO);
        });

        it('lists every command for an implementor', async () => {
            accountRepositoryStub.getGmLevelById.resolves(GmLevelEnum.IMPLEMENTOR);

            await commandManager.execute({ message: '/help', player: playerStub });

            expect(helpLines()).to.have.length(4);
        });

        it('does not treat a longer word starting with /help as /help', async () => {
            await commandManager.execute({ message: '/helpme', player: playerStub });

            expect(helpLines()).to.deep.equal(['Invalid command: /helpme']);
        });
    });

    it('answers an unknown command', async () => {
        await commandManager.execute({ message: '/invalid', player: playerStub });

        expect(loggerStub.info.calledWith('[CommandManager] Invalid command: /invalid')).to.be.true;
        expect(helpLines()).to.deep.equal(['Invalid command: /invalid']);
    });

    it('runs a player command without reading the GM level', async () => {
        await commandManager.execute({ message: '/stat ht 1', player: playerStub });

        expect(handlers['/stat'].execute.calledOnce).to.be.true;
        expect(handlers['/stat'].execute.firstCall.args[1].getArgs()).to.deep.equal(['ht', '1']);
        expect(accountRepositoryStub.getGmLevelById.called).to.be.false;
    });

    describe('GM commands', () => {
        it('refuses a GM command to a player with the same reply as an unknown command', async () => {
            await commandManager.execute({ message: '/gold 1000000', player: playerStub });

            expect(handlers['/gold'].execute.called).to.be.false;
            expect(helpLines()).to.deep.equal(['Invalid command: /gold']);
            expect(accountRepositoryStub.getGmLevelById.calledWith(42)).to.be.true;
            expect(loggerStub.info.calledWithMatch('Denied /gold to tester')).to.be.true;
        });

        it('refuses a command above the GM level', async () => {
            accountRepositoryStub.getGmLevelById.resolves(GmLevelEnum.LOW_WIZARD);

            await commandManager.execute({ message: '/gold 1', player: playerStub });

            expect(handlers['/gold'].execute.called).to.be.false;
        });

        it('runs a command at or below the GM level and logs it', async () => {
            accountRepositoryStub.getGmLevelById.resolves(GmLevelEnum.LOW_WIZARD);

            await commandManager.execute({ message: '/goto area village', player: playerStub });

            expect(handlers['/goto'].execute.calledOnce).to.be.true;
            expect(loggerStub.info.calledWith('[GM] tester (gm level 1) ran: /goto area village')).to.be.true;
        });

        it('needs IMPLEMENTOR for a command missing from the permission table', async () => {
            accountRepositoryStub.getGmLevelById.resolves(GmLevelEnum.GOD);
            await commandManager.execute({ message: '/secret', player: playerStub });
            expect(handlers['/secret'].execute.called).to.be.false;

            accountRepositoryStub.getGmLevelById.resolves(GmLevelEnum.IMPLEMENTOR);
            await commandManager.execute({ message: '/secret', player: playerStub });
            expect(handlers['/secret'].execute.calledOnce).to.be.true;
        });

        it('treats a failed GM level lookup as PLAYER', async () => {
            accountRepositoryStub.getGmLevelById.rejects(new Error('db down'));

            await commandManager.execute({ message: '/gold 1', player: playerStub });

            expect(handlers['/gold'].execute.called).to.be.false;
            expect(loggerStub.error.calledOnce).to.be.true;
        });

        it('treats a missing account repository as PLAYER', async () => {
            build({ accountRepository: undefined });

            await commandManager.execute({ message: '/gold 1', player: playerStub });

            expect(handlers['/gold'].execute.called).to.be.false;
        });
    });
});
