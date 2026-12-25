/**
 * AbilityRegistry - Central map of all abilities keyed by ID.
 *
 * Import and register every ability here so that the rest of the
 * system can look them up by ID string.
 */

import { setAbilityCostLookup, setAbilityTagResolver, type AbilityStatic } from './Ability';
import { setCastPriorityAbilityLookup } from '../game/units/castPriority';
import { ThrowRock } from '../card_defs/0107_ThrowRock/0107Ability';
import { ThrowChargedRock } from '../card_defs/0108_ThrowChargedRock/0108Ability';
import { ThrowKnife } from '../card_defs/0109_ThrowKnife/0109Ability';
import { DodgeAbility } from '../card_defs/0101_Dodge/0101Ability';
import { SlimeShotAbility } from '../card_defs/0001_SlimeShot/0001Ability';
import { DoublePunchAbility } from '../card_defs/0116_DoublePunch/0116Ability';
import { StrongPunchAbility } from '../card_defs/0117_StrongPunch/0117Ability';
import { SneakyPunchAbility } from '../card_defs/0118_SneakyPunch/0118Ability';
import { ChargingPunchAbility } from '../card_defs/0119_ChargingPunch/0119Ability';
import { PunchNEWAbility } from '../card_defs/0120_PunchNEW/0120Ability';
import { SwingStickAbility_0103 } from '../card_defs/0103_SwingStick/0103Ability';
import { SwingBatAbility_0115 } from '../card_defs/0115_SwingBat/0115Ability';
import { LaserSwordAbility } from '../card_defs/0105_LaserSword/0105Ability';
import { DarkWolfBiteAbility } from '../card_defs/dark_animals/0003_DarkWolfBite/0003Ability';
import { AlphaWolfClawAbility } from '../card_defs/dark_animals/0004_AlphaWolfClaw/0004Ability';
import { AlphaWolfSummonAbility } from '../card_defs/dark_animals/0005_AlphaWolfSummon/0005Ability';
import { BoarChargeAbility } from '../card_defs/dark_animals/0006_BoarCharge/0006Ability';
import { AlphaWolfChargeAbility } from '../card_defs/dark_animals/0007_AlphaWolfCharge/0007Ability';
import { AlphaWolfTripleChargeAbility } from '../card_defs/dark_animals/0011_AlphaWolfTripleCharge/0011Ability';
import { AlphaWolfScratchAbility } from '../card_defs/dark_animals/0012_AlphaWolfScratch/0012Ability';
import { SwarmlingBiteAbility } from '../card_defs/dark_animals/0013_SwarmlingBite/0013Ability';
import { RaiseShieldAbility } from '../card_defs/0104_RaiseShield/0104Ability';
import { LaserShieldAbility } from '../card_defs/0106_LaserShield/0106Ability';
import { ThrowTorchAbility } from '../card_defs/utility/0601_ThrowTorch/0601Ability';
import { ResurrectAbility } from '../card_defs/utility/0602_Resurrect/0602Ability';
import { PistolAbility } from '../card_defs/0203_Pistol/0203Ability';
import { SMGAbility } from '../card_defs/0204_SMG/0204Ability';
import { ShotgunAbility } from '../card_defs/0205_Shotgun/0205Ability';
import { ShiningBlockAbility } from '../card_defs/0110_ShiningBlock/0110Ability';
import { BeastClawAbility } from '../card_defs/utility/0611_BeastClaw/0611Ability';
import { ClawAbility } from '../card_defs/0111_Claw/0111Ability';
import { SwingSwordAbility } from '../card_defs/0112_SwingSword/0112Ability';
import { AbsorptionShieldAbility } from '../card_defs/0113_AbsorptionShield/0113Ability';
import { EnergyBlastAbility } from '../card_defs/0114_EnergyBlast/0114Ability';
import { ConeOfLightAbility } from '../card_defs/0121_ConeOfLight/0121Ability';
import { ImpactConversionAbility } from '../card_defs/05_earth_core/0521_ImpactConversion/0521Ability';
import { BedrockScavengerAbility } from '../card_defs/05_earth_core/0522_BedrockScavenger/0522Ability';
import { DeepResonanceAbility } from '../card_defs/05_earth_core/0523_DeepResonance/0523Ability';
import { EarthernPunchAbility } from '../card_defs/05_earth_core/0524_EarthernPunch/0524Ability';
import { ShakingGroundAbility } from '../card_defs/05_earth_core/0525_ShakingGround/0525Ability';
import { ShatterAbility } from '../card_defs/05_earth_core/0526_Shatter/0526Ability';
import { FaultHarvest } from '../card_defs/05_earth_core/0528_FaultHarvest/0528Ability';
import { SeismicGuard } from '../card_defs/05_earth_core/0529_SeismicGuard/0529Ability';
import { StoneTomb } from '../card_defs/05_earth_core/0530_StoneTomb/0530Ability';
import { RockSpikeAbility_0537 } from '../card_defs/05_earth_core/0537_RockSpike/0537Ability';
import { ImpactWallAbility_0538 } from '../card_defs/05_earth_core/0538_ImpactWall/0538Ability';
import { RockWallAbility_0539 } from '../card_defs/05_earth_core/0539_RockWall/0539Ability';
import { KnockAbility } from '../card_defs/05_earth_core/0531_Knock/0531Ability';
import { AnchoredTremor } from '../card_defs/05_earth_core/0532_AnchoredTremor/0532Ability';
import { StoneyPunch } from '../card_defs/05_earth_core/0533_StoneyPunch/0533Ability';
import { DiggingClawsAbility } from '../card_defs/05_earth_core/0534_DiggingClaws/0534Ability';
import { EarthCoreThrowRock } from '../card_defs/05_earth_core/0535_EarthCoreThrowRock/0535Ability';
import { GatherStoneAbility_0536 } from '../card_defs/05_earth_core/0536_GatherStone/0536Ability';
import { ThornbinderBrambleAbility } from '../card_defs/0008_ThornbinderBramble/0008Ability';
import { ThornbinderThornBurstAbility } from '../card_defs/0022_ThornbinderThornBurst/0022Ability';
import { ThornStompAbility } from '../card_defs/0016_ThornStomp/0016Ability';
import { LanterniteStrikeAbility } from '../card_defs/0010_LanterniteStrike/0010Ability';
import { LanterniteNestAuraAbility } from '../card_defs/dark_animals/0014_LanterniteNestAura/0014Ability';
import { LightEaterAbility } from '../card_defs/dark_animals/0018_LightEater/0018Ability';
import { PhantomDecoyAbility } from '../card_defs/dark_animals/0019_PhantomDecoy/0019Ability';
import { PhantomEchoAbility } from '../card_defs/dark_animals/0021_PhantomEcho/0021Ability';
import { DisplacerBoltAbility } from '../card_defs/dark_animals/0017_DisplacerBolt/0017Ability';
import { FrenziedDisplacerBoltAbility } from '../card_defs/dark_animals/0020_FrenziedDisplacerBolt/0020Ability';
import { HuskGraspAbility } from '../card_defs/11_enemy_husk/1101_HuskGrasp/1101Ability';
import { MiasmaAbility } from '../card_defs/11_enemy_husk/1102_Miasma/1102Ability';
import { DiseaseCloudAbility } from '../card_defs/11_enemy_husk/1103_DiseaseCloud/1103Ability';
import { GaolersHookAbility_1201 } from '../card_defs/12_enemy_warden/1201_GaolersHook/1201Ability';
import { ExecutionSlamAbility_1202 } from '../card_defs/12_enemy_warden/1202_ExecutionSlam/1202Ability';
import { BulwarkAbility_1203 } from '../card_defs/12_enemy_warden/1203_Bulwark/1203Ability';
import { RearrangeAbility_1401 } from '../card_defs/14_enemy_court_magician/1401_Rearrange/1401Ability';
import { ShardNovaAbility_1402 } from '../card_defs/14_enemy_court_magician/1402_ShardNova/1402Ability';
import { CrystalVolleyAbility_1403 } from '../card_defs/14_enemy_court_magician/1403_CrystalVolley/1403Ability';
import { CrystalRamAbility_1404 } from '../card_defs/14_enemy_court_magician/1404_CrystalRam/1404Ability';
import { BlinkAbility_1405 } from '../card_defs/14_enemy_court_magician/1405_Blink/1405Ability';
import { MirrorSwapAbility_1406 } from '../card_defs/14_enemy_court_magician/1406_MirrorSwap/1406Ability';
import { ConjureCrystalAbility_1407 } from '../card_defs/14_enemy_court_magician/1407_ConjureCrystal/1407Ability';
import { CrystalBurstAbility_1408 } from '../card_defs/14_enemy_court_magician/1408_CrystalBurst/1408Ability';
import { CrystalGlideAbility_1409 } from '../card_defs/14_enemy_court_magician/1409_CrystalGlide/1409Ability';
import { ForkedBoltAbility_1410 } from '../card_defs/14_enemy_court_magician/1410_ForkedBolt/1410Ability';
import { CrystalLaserAbility_1490 } from '../card_defs/14_enemy_court_magician/1490_CrystalLaser/1490Ability';
import { ThornFansAbility_1601 } from '../card_defs/16_enemy_garden_heart/1601_ThornFans/1601Ability';
import { LobSeedAbility_1602 } from '../card_defs/16_enemy_garden_heart/1602_LobSeed/1602Ability';
import '../card_defs/16_enemy_garden_heart/gardenHeartRegistrations';
import { RunnerVineAbility_1604 } from '../card_defs/16_enemy_garden_heart/1604_RunnerVine/1604Ability';
import { SnapBiteAbility_1610 } from '../card_defs/16_enemy_garden_heart/1610_SnapBite/1610Ability';
import { SpikeRingAbility_1605 } from '../card_defs/16_enemy_garden_heart/1605_SpikeRing/1605Ability';
import {
    PinwheelAbility_1607,
    PinwheelDoubledAbility_1609,
} from '../card_defs/16_enemy_garden_heart/1607_Pinwheel/1607Ability';
import { BloomBurstAbility_1608 } from '../card_defs/16_enemy_garden_heart/1608_BloomBurst/1608Ability';
import { DrinkLightAbility_1606 } from '../card_defs/16_enemy_garden_heart/1606_DrinkLight/1606Ability';
import { BoardMoveAbility_1801 } from '../card_defs/18_enemy_chess/1801_BoardMove/1801Ability';
import { JAILOR_ABILITIES } from '../card_defs/19_enemy_jailor/jailorAbilities';
import { DogBiteAbility } from '../card_defs/07_command_core/0701_DogBite/0701Ability';
import { PounceAbility } from '../card_defs/07_command_core/0702_Pounce/0702Ability';
import { SicEmAbility } from '../card_defs/07_command_core/0704_SicEm/0704Ability';
import { FlingThornAbility_0705 } from '../card_defs/07_command_core/0705_FlingThorn/0705Ability';
import { BramblePatchStrikeAbility_0706 } from '../card_defs/07_command_core/0706_BramblePatch/0706Ability';
import { BramblePatchCommandAbility_0707 } from '../card_defs/07_command_core/0707_BramblePatchCommand/0707Ability';
import { OrderAttackAbility } from '../card_defs/07_command_core/0708_OrderAttack/0708Ability';
import { GuardAbility } from '../card_defs/07_command_core/0712_Guard/0712Ability';
import { SpiritStrikeAbility } from '../card_defs/07_command_core/0710_SpiritStrike/0710Ability';
import { SpiritFlurryAbility } from '../card_defs/07_command_core/0711_SpiritFlurry/0711Ability';
import { SpiritStormAbility } from '../card_defs/07_command_core/0713_SpiritStorm/0713Ability';
import { FlingThornCommandAbility_0714 } from '../card_defs/07_command_core/0714_FlingThornCommand/0714Ability';
import { DisplacementStrikeAbility } from '../card_defs/07_command_core/0715_DisplacementStrike/0715Ability';
import { DisplacementStrikePetAbility } from '../card_defs/07_command_core/0716_DisplacementStrikePet/0716Ability';
import { LightBlastAbility } from '../card_defs/08_light_core/0801_LightBlast/0801Ability';
import { LightImbuementAbility } from '../card_defs/08_light_core/0802_LightImbuement/0802Ability';
import { ImbuedBatAbility } from '../card_defs/08_light_core/0803_ImbuedBat/0803Ability';
import { GatherLightAbility } from '../card_defs/08_light_core/0804_GatherLight/0804Ability';
import { ShieldOfLightAbility } from '../card_defs/08_light_core/0805_ShieldOfLight/0805Ability';
import { LayHandsAbility } from '../card_defs/08_light_core/0806_LayHands/0806Ability';
import { WordCommandAbility } from '../card_defs/08_light_core/0807_WordCommand/0807Ability';
import { GravityLocusAbility } from '../card_defs/09_gravity_core/0901_GravityLocus/0901Ability';
import { ForcePushAbility } from '../card_defs/09_gravity_core/0902_ForcePush/0902Ability';
import { GravityInversionAbility } from '../card_defs/09_gravity_core/0903_GravityInversion/0903Ability';
import { GravityShieldAbility } from '../card_defs/09_gravity_core/0904_GravityShield/0904Ability';
import { EaseBurdensAbility } from '../card_defs/09_gravity_core/0906_EaseBurdens/0906Ability';
import { SingularityAbility_0907 } from '../card_defs/09_gravity_core/0907_Singularity/0907Ability';
import { CollapseAbility } from '../card_defs/09_gravity_core/0905_Collapse/0905Ability';
import { BloodMendAbility_0301 } from '../card_defs/03_blood_mage/0301_BloodMend/0301Ability';
import { BurstAbility_0302 } from '../card_defs/03_blood_mage/0302_Burst/0302Ability';
import { BloodShardAbility_0304 } from '../card_defs/03_blood_mage/0304_BloodShard/0304Ability';
import { BloodPactAbility_0305 } from '../card_defs/03_blood_mage/0305_BloodPact/0305Ability';
import { BloodyClawsAbility_0306 } from '../card_defs/03_blood_mage/0306_BloodyClaws/0306Ability';
import { IceClawsAbility_1501 } from '../card_defs/15_water/1501_IceClaws/1501Ability';
import { IceShardsAbility_1502 } from '../card_defs/15_water/1502_IceShards/1502Ability';
import { FrozenFieldAbility_1503 } from '../card_defs/15_water/1503_FrozenField/1503Ability';
import { CreateSwordAbility } from '../card_defs/10_armory_core/1001_CreateSword/1001Ability';
import { ImprovisedSwordAbility } from '../card_defs/10_armory_core/1002_ImprovisedSword/1002Ability';
import { ThrowSwordAbility } from '../card_defs/10_armory_core/1003_ThrowSword/1003Ability';
import { DeployTurretAbility } from '../card_defs/10_armory_core/1004_DeployTurret/1004Ability';
import { CreateMaceAbility_1005 } from '../card_defs/10_armory_core/1005_CreateMace/1005Ability';
import { ChargeMaceAbility_1006 } from '../card_defs/10_armory_core/1006_ChargeMace/1006Ability';
import { WhirlAbility_1007 } from '../card_defs/10_armory_core/1007_Whirl/1007Ability';
import { CreateShieldAbility_1008 } from '../card_defs/10_armory_core/1008_CreateShield/1008Ability';
import { ReleaseChargeAbility_1009 } from '../card_defs/10_armory_core/1009_ReleaseCharge/1009Ability';
import { ThrowShieldAbility_1010 } from '../card_defs/10_armory_core/1010_ThrowShield/1010Ability';
import { RepairPostAbility_1011 } from '../card_defs/10_armory_core/1011_RepairPost/1011Ability';
import { ArcBoltAbility_1301 } from '../card_defs/13_storm_core/1301_ArcBolt/1301Ability';
import { StaticStepAbility_1302 } from '../card_defs/13_storm_core/1302_StaticStep/1302Ability';
import { ChainLightningAbility_1303 } from '../card_defs/13_storm_core/1303_ChainLightning/1303Ability';
import { ThunderclapAbility_1304 } from '../card_defs/13_storm_core/1304_Thunderclap/1304Ability';
import { WindBladeAbility_1701 } from '../card_defs/17_winddancer_core/1701_WindBlade/1701Ability';
import { SwiftDashAbility_1702 } from '../card_defs/17_winddancer_core/1702_SwiftDash/1702Ability';
import { WindSlashAbility_1703 } from '../card_defs/17_winddancer_core/1703_WindSlash/1703Ability';
import { GaleSpinAbility_1704 } from '../card_defs/17_winddancer_core/1704_GaleSpin/1704Ability';
import { WhirlingEdgeAbility_1705 } from '../card_defs/17_winddancer_core/1705_WhirlingEdge/1705Ability';
import { registerArmoryContent } from '../card_defs/10_armory_core/register';
import { WaitAbility } from './WaitAbility';

const ABILITY_MAP: Map<string, AbilityStatic> = new Map();

function register(ability: AbilityStatic): void {
    if (!ability.getTargets) {
        ability.getTargets = () => ability.targets;
    }
    if (!ability.getMaxUses) {
        ability.getMaxUses = () => ability.maxUses ?? 1;
    }
    ABILITY_MAP.set(ability.id, ability);
}

// -- Register ability-group content (conjured weapons, sentry defs) --
registerArmoryContent();

// -- Register all abilities --
register(WaitAbility);
register(ThrowKnife);
register(ThrowRock);
register(ThrowChargedRock);
register(DodgeAbility);
register(SlimeShotAbility);
register(DoublePunchAbility);
register(StrongPunchAbility);
register(SneakyPunchAbility);
register(ChargingPunchAbility);
register(PunchNEWAbility);
register(SwingStickAbility_0103);
register(SwingBatAbility_0115);
register(LaserSwordAbility);
register(DarkWolfBiteAbility);
register(AlphaWolfClawAbility);
register(AlphaWolfSummonAbility);
register(BoarChargeAbility);
register(AlphaWolfChargeAbility);
register(AlphaWolfTripleChargeAbility);
register(AlphaWolfScratchAbility);
register(SwarmlingBiteAbility);
register(RaiseShieldAbility);
register(LaserShieldAbility);
register(ThrowTorchAbility);
register(PistolAbility);
register(SMGAbility);
register(ShotgunAbility);
register(ShiningBlockAbility);
register(BeastClawAbility);
register(ResurrectAbility);
register(ClawAbility);
register(SwingSwordAbility);
register(AbsorptionShieldAbility);
register(EnergyBlastAbility);
register(ConeOfLightAbility);
register(ImpactConversionAbility);
register(BedrockScavengerAbility);
register(DeepResonanceAbility);
register(EarthernPunchAbility);
register(ShakingGroundAbility);
register(ShatterAbility);
register(FaultHarvest);
register(SeismicGuard);
register(StoneTomb);
register(RockSpikeAbility_0537);
register(ImpactWallAbility_0538);
register(RockWallAbility_0539);
register(KnockAbility);
register(AnchoredTremor);
register(StoneyPunch);
register(DiggingClawsAbility);
register(EarthCoreThrowRock);
register(GatherStoneAbility_0536);
register(ThornbinderBrambleAbility);
register(ThornbinderThornBurstAbility);
register(ThornStompAbility);
register(LanterniteStrikeAbility);
register(LanterniteNestAuraAbility);
register(DisplacerBoltAbility);
register(FrenziedDisplacerBoltAbility);
register(LightEaterAbility);
register(PhantomDecoyAbility);
register(PhantomEchoAbility);
register(HuskGraspAbility);
register(MiasmaAbility);
register(DiseaseCloudAbility);
register(GaolersHookAbility_1201);
register(ExecutionSlamAbility_1202);
register(BulwarkAbility_1203);
register(RearrangeAbility_1401);
register(ShardNovaAbility_1402);
register(CrystalVolleyAbility_1403);
register(CrystalRamAbility_1404);
register(BlinkAbility_1405);
register(MirrorSwapAbility_1406);
register(ConjureCrystalAbility_1407);
register(CrystalBurstAbility_1408);
register(CrystalGlideAbility_1409);
register(ForkedBoltAbility_1410);
register(CrystalLaserAbility_1490);
register(ThornFansAbility_1601);
register(LobSeedAbility_1602);
register(RunnerVineAbility_1604);
register(SnapBiteAbility_1610);
register(SpikeRingAbility_1605);
register(PinwheelAbility_1607);
register(BloomBurstAbility_1608);
register(PinwheelDoubledAbility_1609);
register(DrinkLightAbility_1606);
register(BoardMoveAbility_1801);
JAILOR_ABILITIES.forEach(register);
register(DogBiteAbility);
register(PounceAbility);
register(SicEmAbility);
register(FlingThornAbility_0705);
register(BramblePatchStrikeAbility_0706);
register(BramblePatchCommandAbility_0707);
register(OrderAttackAbility);
register(GuardAbility);
register(SpiritStrikeAbility);
register(SpiritFlurryAbility);
register(SpiritStormAbility);
register(FlingThornCommandAbility_0714);
register(DisplacementStrikeAbility);
register(DisplacementStrikePetAbility);
register(LightBlastAbility);
register(LightImbuementAbility);
register(ImbuedBatAbility);
register(GatherLightAbility);
register(ShieldOfLightAbility);
register(LayHandsAbility);
register(WordCommandAbility);
register(GravityLocusAbility);
register(ForcePushAbility);
register(GravityInversionAbility);
register(GravityShieldAbility);
register(EaseBurdensAbility);
register(SingularityAbility_0907);
register(CollapseAbility);
register(BloodMendAbility_0301);
register(BurstAbility_0302);
register(BloodShardAbility_0304);
register(BloodPactAbility_0305);
register(BloodyClawsAbility_0306);
register(IceClawsAbility_1501);
register(IceShardsAbility_1502);
register(FrozenFieldAbility_1503);
register(CreateSwordAbility);
register(ImprovisedSwordAbility);
register(ThrowSwordAbility);
register(DeployTurretAbility);
register(CreateMaceAbility_1005);
register(ChargeMaceAbility_1006);
register(WhirlAbility_1007);
register(CreateShieldAbility_1008);
register(ReleaseChargeAbility_1009);
register(ThrowShieldAbility_1010);
register(RepairPostAbility_1011);
register(ArcBoltAbility_1301);
register(StaticStepAbility_1302);
register(ChainLightningAbility_1303);
register(ThunderclapAbility_1304);
register(WindBladeAbility_1701);
register(SwiftDashAbility_1702);
register(WindSlashAbility_1703);
register(GaleSpinAbility_1704);
register(WhirlingEdgeAbility_1705);

setAbilityTagResolver((id) => ABILITY_MAP.get(id)?.tags ?? []);
setAbilityCostLookup((id) => ABILITY_MAP.get(id));
setCastPriorityAbilityLookup((id) => ABILITY_MAP.get(id));

/** Look up an ability by its ID. */
export function getAbility(id: string): AbilityStatic | undefined {
    return ABILITY_MAP.get(id);
}

/**
 * Register an ability for use in test scenarios.
 * Only call from test scenario files — this mutates the global registry.
 * Idempotent: re-registering the same id overwrites the previous entry.
 */
export function registerAbilityForTest(ability: AbilityStatic): void {
    register(ability);
}

/** Get all registered abilities. */
export function getAllAbilities(): AbilityStatic[] {
    return Array.from(ABILITY_MAP.values());
}

/** Check if an ability ID is registered. */
export function hasAbility(id: string): boolean {
    return ABILITY_MAP.has(id);
}
