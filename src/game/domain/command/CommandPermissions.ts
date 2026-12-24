import { GmLevelEnum } from '@/core/enum/GmLevelEnum';
import BlockModeCommand from './command/blockMode/BlockModeCommand';
import ClearSkillCommand from './command/clearSkill/ClearSkillCommand';
import ClearSkillGroupCommand from './command/clearSkillGroup/ClearSkillGroupCommand';
import CloseShopCommand from './command/closeShop/CloseShopCommand';
import DebugCommand from './command/debug/DebugCommand';
import ExperienceCommand from './command/exp/ExperienceCommand';
import GoldCommand from './command/gold/GoldCommand';
import GotoCommand from './command/goto/GotoCommand';
import HorseLevelCommand from './command/horseLevel/HorseLevelCommand';
import HorseNameCommand from './command/horseName/HorseNameCommand';
import HorseRideCommand from './command/horseRide/HorseRideCommand';
import HorseSetStatCommand from './command/horseSetStat/HorseSetStatCommand';
import HorseStateCommand from './command/horseState/HorseStateCommand';
import HorseUnmountCommand from './command/horseUnmount/HorseUnmountCommand';
import InvokeCommand from './command/invoke/InvokeCommand';
import ItemCommand from './command/item/ItemCommand';
import ListCommand from './command/list/ListCommand';
import LogoutCommand from './command/logout/LogoutCommand';
import LevelCommand from './command/lvl/LevelCommand';
import PolymorphCommand from './command/polymorph/PolymorphCommand';
import PrivilegeCommand from './command/privilege/PrivilegeCommand';
import QuitCommand from './command/quit/QuitCommand';
import RestartHereCommand from './command/restartHere/RestartHereCommand';
import RestartTownCommand from './command/restartTown/RestartTownCommand';
import RideCommand from './command/ride/RideCommand';
import SelectCommand from './command/select/SelectCommand';
import SkillUpCommand from './command/skillUp/SkillUpCommand';
import StatCommand from './command/stat/StatCommand';
import UserHorseBackCommand from './command/userHorseBack/UserHorseBackCommand';
import UserHorseFeedCommand from './command/userHorseFeed/UserHorseFeedCommand';
import UserHorseRideCommand from './command/userHorseRide/UserHorseRideCommand';

/**
 * The GM level each command needs. This is the single place to audit who can
 * run what.
 *
 * Deny by default: a command that is not listed here needs IMPLEMENTOR, so a
 * new command is never open to players by accident. Add it here explicitly.
 *
 * PLAYER-level commands are the ones the stock client sends during normal play
 * (status window, skill window, death screen, horse keys, settings), or that
 * only act on the caller and spend their own resources.
 */
export const COMMAND_GM_LEVELS: ReadonlyMap<string, GmLevelEnum> = new Map<string, GmLevelEnum>([
    // Sent by the client during normal play, or only affect the caller.
    [BlockModeCommand.getName(), GmLevelEnum.PLAYER],
    [CloseShopCommand.getName(), GmLevelEnum.PLAYER],
    [LogoutCommand.getName(), GmLevelEnum.PLAYER],
    [QuitCommand.getName(), GmLevelEnum.PLAYER],
    [SelectCommand.getName(), GmLevelEnum.PLAYER],
    [RestartHereCommand.getName(), GmLevelEnum.PLAYER],
    [RestartTownCommand.getName(), GmLevelEnum.PLAYER],
    [SkillUpCommand.getName(), GmLevelEnum.PLAYER], // spends skill points
    [StatCommand.getName(), GmLevelEnum.PLAYER], // spends status points, capped
    [RideCommand.getName(), GmLevelEnum.PLAYER], // needs an owned, living horse
    [HorseRideCommand.getName(), GmLevelEnum.PLAYER],
    [HorseUnmountCommand.getName(), GmLevelEnum.PLAYER],
    [HorseNameCommand.getName(), GmLevelEnum.PLAYER], // consumes a horse sugar
    [HorseStateCommand.getName(), GmLevelEnum.PLAYER], // read-only
    [UserHorseRideCommand.getName(), GmLevelEnum.PLAYER],
    [UserHorseBackCommand.getName(), GmLevelEnum.PLAYER],
    [UserHorseFeedCommand.getName(), GmLevelEnum.PLAYER],

    // Moderation tools.
    [GotoCommand.getName(), GmLevelEnum.LOW_WIZARD],
    [ListCommand.getName(), GmLevelEnum.LOW_WIZARD],
    [DebugCommand.getName(), GmLevelEnum.LOW_WIZARD],

    // Change the world or a character, but not the economy.
    [InvokeCommand.getName(), GmLevelEnum.WIZARD],
    [PolymorphCommand.getName(), GmLevelEnum.WIZARD],
    [HorseLevelCommand.getName(), GmLevelEnum.WIZARD],
    [HorseSetStatCommand.getName(), GmLevelEnum.WIZARD],

    // Create value out of nothing.
    [ItemCommand.getName(), GmLevelEnum.HIGH_WIZARD],
    [GoldCommand.getName(), GmLevelEnum.HIGH_WIZARD],
    [ExperienceCommand.getName(), GmLevelEnum.HIGH_WIZARD],
    [LevelCommand.getName(), GmLevelEnum.HIGH_WIZARD],
    [ClearSkillCommand.getName(), GmLevelEnum.HIGH_WIZARD],
    [ClearSkillGroupCommand.getName(), GmLevelEnum.HIGH_WIZARD],

    // Server-wide rates.
    [PrivilegeCommand.getName(), GmLevelEnum.GOD],
]);

export function getRequiredGmLevel(commandName: string): GmLevelEnum {
    return COMMAND_GM_LEVELS.get(commandName) ?? GmLevelEnum.IMPLEMENTOR;
}
