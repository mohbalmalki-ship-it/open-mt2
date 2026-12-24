/**
 * GM authority levels, in the same order as the original server's
 * GM_PLAYER .. GM_IMPLEMENTOR. Stored on `auth.account.gmLevel`.
 * A higher level includes every permission of the levels below it.
 */
export enum GmLevelEnum {
    PLAYER = 0,
    LOW_WIZARD = 1,
    WIZARD = 2,
    HIGH_WIZARD = 3,
    GOD = 4,
    IMPLEMENTOR = 5,
}

export function isGmLevel(value: unknown): value is GmLevelEnum {
    return (
        Number.isInteger(value) &&
        (value as number) >= GmLevelEnum.PLAYER &&
        (value as number) <= GmLevelEnum.IMPLEMENTOR
    );
}
