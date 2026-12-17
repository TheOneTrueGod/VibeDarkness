/** The enemy unit defs an admin may summon, bosses first. */
import { UnitTag } from '../units/unitTag';
import { getEnemyUnitDefIds, getUnitStaticTags } from '../units/unit_defs/unitDef';

export interface AdminSummonCatalogEntry {
    characterId: string;
    name: string;
    isBoss: boolean;
}

/** "alpha_wolf" -> "Alpha Wolf". */
function displayNameOf(characterId: string): string {
    return characterId
        .split('_')
        .filter((w) => w !== '')
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
}

export function getAdminSummonCatalog(): AdminSummonCatalogEntry[] {
    return getEnemyUnitDefIds()
        .map((id) => ({
            characterId: id as string,
            name: displayNameOf(id),
            isBoss: getUnitStaticTags(id).includes(UnitTag.Boss),
        }))
        .sort((a, b) => {
            if (a.isBoss !== b.isBoss) return a.isBoss ? -1 : 1;
            return a.name.localeCompare(b.name);
        });
}
