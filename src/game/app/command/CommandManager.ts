import Player from '@/core/domain/entities/game/player/Player';
import { ChatMessageTypeEnum } from '@/core/enum/ChatMessageTypeEnum';
import { GmLevelEnum } from '@/core/enum/GmLevelEnum';
import Logger from '@/core/infra/logger/Logger';
import Command from '@/game/domain/command/Command';
import { CommandMapValue } from '@/game/domain/command/Commands';
import { getRequiredGmLevel } from '@/game/domain/command/CommandPermissions';

type GmLevelSource = { getGmLevelById(accountId: number): Promise<GmLevelEnum> };

export default class CommandManager {
    private readonly logger: Logger;
    private readonly commands: Map<string, CommandMapValue<Command>>;
    private readonly accountRepository?: GmLevelSource;
    private readonly container;

    constructor(container: {
        logger: Logger;
        commands: Map<string, CommandMapValue<Command>>;
        accountRepository?: GmLevelSource;
        [key: string]: any;
    }) {
        this.logger = container.logger;
        this.commands = container.commands;
        this.accountRepository = container.accountRepository;
        this.container = container;
    }

    async execute({ message, player }: { message: string; player: Player }) {
        //TODO: validate ban words
        const [commandName, ...args] = message.split(' ');

        if (commandName === '/help') {
            await this.sendHelp(player);
            return;
        }

        const commandBuilder = this.commands.get(commandName);
        const requiredGmLevel = getRequiredGmLevel(commandName);

        if (!commandBuilder) {
            this.logger.info(`[CommandManager] Invalid command: ${commandName}`);
            this.replyInvalid(player, commandName);
            return;
        }

        if (requiredGmLevel > GmLevelEnum.PLAYER) {
            const gmLevel = await this.getGmLevel(player);

            if (gmLevel < requiredGmLevel) {
                // Same reply as an unknown command, so players cannot probe for GM commands.
                this.logger.info(
                    `[CommandManager] Denied ${commandName} to ${player.getName()} (gm level ${gmLevel}, needs ${requiredGmLevel})`,
                );
                this.replyInvalid(player, commandName);
                return;
            }

            this.logger.info(`[GM] ${player.getName()} (gm level ${gmLevel}) ran: ${message}`);
        }

        const { command: Command, createHandler } = commandBuilder;

        const command = new Command({ args });
        const commandHandler = createHandler(this.container);
        await commandHandler.execute(player, command);
    }

    private async sendHelp(player: Player) {
        const gmLevel = await this.getGmLevel(player);

        for (const { command } of this.commands.values()) {
            if (getRequiredGmLevel(command.getName()) > gmLevel) continue;

            const example = command.getExample() ? `- Example: ${command.getExample()}` : '';
            player.chat({
                message: `Command: ${command.getName()} - Description: ${command.getDescription()} ${example} `,
                messageType: ChatMessageTypeEnum.INFO,
            });
        }
    }

    /** Fails closed: any lookup problem means PLAYER. */
    private async getGmLevel(player: Player): Promise<GmLevelEnum> {
        if (!this.accountRepository) return GmLevelEnum.PLAYER;

        try {
            return await this.accountRepository.getGmLevelById(player.getAccountId());
        } catch (error) {
            this.logger.error(`[CommandManager] Could not read the GM level of ${player.getName()}: ${error}`);
            return GmLevelEnum.PLAYER;
        }
    }

    private replyInvalid(player: Player, commandName: string) {
        player.chat({
            message: `Invalid command: ${commandName}`,
            messageType: ChatMessageTypeEnum.INFO,
        });
    }
}
