import type { CardDef } from './types';
import { asCardDefId } from './types';
import { ThrowRockCard } from './0107_ThrowRock/0107Ability';
import { ThrowChargedRockCard } from './0108_ThrowChargedRock/0108Ability';
import { ThrowKnifeCard } from './0109_ThrowKnife/0109Ability';
import { DodgeCard } from './0101_Dodge/0101Ability';
import { SlimeShotCard } from './0001_SlimeShot/0001Ability';
import { DoublePunchCard } from './0116_DoublePunch/0116Card';
import { StrongPunchCard } from './0117_StrongPunch/0117Ability';
import { SneakyPunchCard } from './0118_SneakyPunch/0118Ability';
import { ChargingPunchCard } from './0119_ChargingPunch/0119Ability';
import { PunchNEWCard } from './0120_PunchNEW/0120Ability';
import { SwingStickCard } from './0103_SwingStick/0103Ability';
import { LaserSwordCard } from './0105_LaserSword/0105Ability';
import { DarkWolfBiteCard } from './dark_animals/0003_DarkWolfBite/0003Ability';
import { HuskGraspCard } from './11_enemy_husk/1101_HuskGrasp/1101Ability';
import { GaolersHookCard } from './12_enemy_warden/1201_GaolersHook/1201Ability';
import { ExecutionSlamCard } from './12_enemy_warden/1202_ExecutionSlam/1202Ability';
import { BulwarkCard } from './12_enemy_warden/1203_Bulwark/1203Ability';
import { RearrangeCard_1401 } from './14_enemy_court_magician/1401_Rearrange/1401Ability';
import { ShardNovaCard_1402 } from './14_enemy_court_magician/1402_ShardNova/1402Ability';
import { CrystalVolleyCard_1403 } from './14_enemy_court_magician/1403_CrystalVolley/1403Ability';
import { CrystalRamCard_1404 } from './14_enemy_court_magician/1404_CrystalRam/1404Ability';
import { BlinkCard_1405 } from './14_enemy_court_magician/1405_Blink/1405Ability';
import { MirrorSwapCard_1406 } from './14_enemy_court_magician/1406_MirrorSwap/1406Ability';
import { ConjureCrystalCard_1407 } from './14_enemy_court_magician/1407_ConjureCrystal/1407Ability';
import { CrystalBurstCard_1408 } from './14_enemy_court_magician/1408_CrystalBurst/1408Ability';
import { CrystalGlideCard_1409 } from './14_enemy_court_magician/1409_CrystalGlide/1409Ability';
import { ForkedBoltCard_1410 } from './14_enemy_court_magician/1410_ForkedBolt/1410Ability';
import { CrystalLaserCard_1490 } from './14_enemy_court_magician/1490_CrystalLaser/1490Ability';
import { ThornFansCard_1601 } from './16_enemy_garden_heart/1601_ThornFans/1601Ability';
import { LobSeedCard_1602 } from './16_enemy_garden_heart/1602_LobSeed/1602Ability';
import { RunnerVineCard_1604 } from './16_enemy_garden_heart/1604_RunnerVine/1604Ability';
import { SnapBiteCard_1610 } from './16_enemy_garden_heart/1610_SnapBite/1610Ability';
import { SpikeRingCard_1605 } from './16_enemy_garden_heart/1605_SpikeRing/1605Ability';
import { PinwheelCard_1607, PinwheelDoubledCard_1609 } from './16_enemy_garden_heart/1607_Pinwheel/1607Ability';
import { BloomBurstCard_1608 } from './16_enemy_garden_heart/1608_BloomBurst/1608Ability';
import { DrinkLightCard_1606 } from './16_enemy_garden_heart/1606_DrinkLight/1606Ability';
import { BoardMoveCard_1801 } from './18_enemy_chess/1801_BoardMove/1801Ability';
import { AlphaWolfClawCard } from './dark_animals/0004_AlphaWolfClaw/0004Ability';
import { AlphaWolfSummonCard } from './dark_animals/0005_AlphaWolfSummon/0005Ability';
import { BoarChargeCard } from './dark_animals/0006_BoarCharge/0006Ability';
import { AlphaWolfChargeCard } from './dark_animals/0007_AlphaWolfCharge/0007Ability';
import { AlphaWolfTripleChargeCard } from './dark_animals/0011_AlphaWolfTripleCharge/0011Ability';
import { AlphaWolfScratchCard } from './dark_animals/0012_AlphaWolfScratch/0012Ability';
import { SwarmlingBiteCard } from './dark_animals/0013_SwarmlingBite/0013Ability';
import { LightEaterCard } from './dark_animals/0018_LightEater/0018Ability';
import { PhantomDecoyCard } from './dark_animals/0019_PhantomDecoy/0019Ability';
import { DisplacerBoltCard } from './dark_animals/0017_DisplacerBolt/0017Ability';
import { FrenziedDisplacerBoltCard } from './dark_animals/0020_FrenziedDisplacerBolt/0020Ability';
import { ThornStompCard } from './0016_ThornStomp/0016Ability';
import { RaiseShieldCard } from './0104_RaiseShield/0104Ability';
import { LaserShieldCard } from './0106_LaserShield/0106Ability';
import { ThrowTorchCard } from './utility/0601_ThrowTorch/0601Ability';
import { ResurrectCard } from './utility/0602_Resurrect/0602Ability';
import { PistolCard } from './0203_Pistol/0203Ability';
import { SMGCard } from './0204_SMG/0204Ability';
import { ShotgunCard } from './0205_Shotgun/0205Ability';
import { ShiningBlockCard } from './0110_ShiningBlock/0110Ability';
import { BeastClawCard } from './utility/0611_BeastClaw/0611Ability';
import { ClawCard } from './0111_Claw/0111Ability';
import { SwingSwordCard } from './0112_SwingSword/0112Ability';
import { SwingBatCard as SwingBatPipeBatCard } from './0115_SwingBat/0115Ability';
import { AbsorptionShieldCard } from './0113_AbsorptionShield/0113Ability';
import { EnergyBlastCard } from './0114_EnergyBlast/0114Ability';
import { ConeOfLightCard } from './0121_ConeOfLight/0121Ability';
import { ImpactConversionCard } from './05_earth_core/0521_ImpactConversion/0521Ability';
import { BedrockScavengerCard } from './05_earth_core/0522_BedrockScavenger/0522Ability';
import { DeepResonanceCard } from './05_earth_core/0523_DeepResonance/0523Ability';
import { EarthernPunchCard } from './05_earth_core/0524_EarthernPunch/0524Ability';
import { ShakingGroundCard } from './05_earth_core/0525_ShakingGround/0525Ability';
import { ShatterCard } from './05_earth_core/0526_Shatter/0526Ability';
import { FaultHarvestCard } from './05_earth_core/0528_FaultHarvest/0528Ability';
import { SeismicGuardCard } from './05_earth_core/0529_SeismicGuard/0529Ability';
import { StoneTombCard } from './05_earth_core/0530_StoneTomb/0530Ability';
import { RockSpikeCard } from './05_earth_core/0537_RockSpike/0537Ability';
import { ImpactWallCard } from './05_earth_core/0538_ImpactWall/0538Ability';
import { RockWallCard } from './05_earth_core/0539_RockWall/0539Ability';
import { KnockCard } from './05_earth_core/0531_Knock/0531Ability';
import { AnchoredTremorCard } from './05_earth_core/0532_AnchoredTremor/0532Ability';
import { StoneyPunchCard } from './05_earth_core/0533_StoneyPunch/0533Ability';
import { DiggingClawsCard } from './05_earth_core/0534_DiggingClaws/0534Ability';
import { EarthCoreThrowRockCard } from './05_earth_core/0535_EarthCoreThrowRock/0535Ability';
import { GatherStoneCard } from './05_earth_core/0536_GatherStone/0536Ability';
import { DogBiteCard } from './07_command_core/0701_DogBite/0701Ability';
import { SicEmCard } from './07_command_core/0704_SicEm/0704Ability';
import { OrderAttackCard } from './07_command_core/0708_OrderAttack/0708Ability';
import { GuardCard } from './07_command_core/0712_Guard/0712Ability';
import { SpiritStormCard } from './07_command_core/0713_SpiritStorm/0713Ability';
import { FlingThornCommandCard_0714 } from './07_command_core/0714_FlingThornCommand/0714Ability';
import { DisplacementStrikeCard } from './07_command_core/0715_DisplacementStrike/0715Ability';
import { BramblePatchCommandCard_0707 } from './07_command_core/0707_BramblePatchCommand/0707Ability';
import { LightBlastCard } from './08_light_core/0801_LightBlast/0801Ability';
import { LightImbuementCard } from './08_light_core/0802_LightImbuement/0802Card';
import { ImbuedBatCard } from './08_light_core/0803_ImbuedBat/0803Card';
import { GatherLightCard } from './08_light_core/0804_GatherLight/0804Card';
import { ShieldOfLightCard } from './08_light_core/0805_ShieldOfLight/0805Ability';
import { LayHandsCard } from './08_light_core/0806_LayHands/0806Ability';
import { WordCommandCard } from './08_light_core/0807_WordCommand/0807Ability';
import { GravityLocusCard } from './09_gravity_core/0901_GravityLocus/0901Ability';
import { ForcePushCard } from './09_gravity_core/0902_ForcePush/0902Ability';
import { GravityInversionCard } from './09_gravity_core/0903_GravityInversion/0903Ability';
import { GravityShieldCard } from './09_gravity_core/0904_GravityShield/0904Ability';
import { EaseBurdensCard } from './09_gravity_core/0906_EaseBurdens/0906Ability';
import { SingularityCard_0907 } from './09_gravity_core/0907_Singularity/0907Ability';
import { CollapseCard } from './09_gravity_core/0905_Collapse/0905Ability';
import { BloodMendCard_0301 } from './03_blood_mage/0301_BloodMend/0301Ability';
import { BurstCard_0302 } from './03_blood_mage/0302_Burst/0302Ability';
import { BloodShardCard_0304 } from './03_blood_mage/0304_BloodShard/0304Ability';
import { BloodPactCard_0305 } from './03_blood_mage/0305_BloodPact/0305Ability';
import { BloodyClawsCard_0306 } from './03_blood_mage/0306_BloodyClaws/0306Ability';
import { IceClawsCard_1501 } from './15_water/1501_IceClaws/1501Ability';
import { IceShardsCard_1502 } from './15_water/1502_IceShards/1502Ability';
import { FrozenFieldCard_1503 } from './15_water/1503_FrozenField/1503Ability';
import { CreateSwordCard } from './10_armory_core/1001_CreateSword/1001Ability';
import { ImprovisedSwordCard } from './10_armory_core/1002_ImprovisedSword/1002Ability';
import { ThrowSwordCard } from './10_armory_core/1003_ThrowSword/1003Ability';
import { DeployTurretCard } from './10_armory_core/1004_DeployTurret/1004Ability';
import { CreateMaceCard } from './10_armory_core/1005_CreateMace/1005Ability';
import { ChargeMaceCard } from './10_armory_core/1006_ChargeMace/1006Ability';
import { WhirlCard } from './10_armory_core/1007_Whirl/1007Ability';
import { CreateShieldCard } from './10_armory_core/1008_CreateShield/1008Ability';
import { ReleaseChargeCard } from './10_armory_core/1009_ReleaseCharge/1009Ability';
import { ThrowShieldCard } from './10_armory_core/1010_ThrowShield/1010Ability';
import { RepairPostCard } from './10_armory_core/1011_RepairPost/1011Ability';
import { ArcBoltCard_1301 } from './13_storm_core/1301_ArcBolt/1301Ability';
import { StaticStepCard_1302 } from './13_storm_core/1302_StaticStep/1302Ability';
import { ChainLightningCard_1303 } from './13_storm_core/1303_ChainLightning/1303Ability';
import { ThunderclapCard_1304 } from './13_storm_core/1304_Thunderclap/1304Ability';
import { WindBladeCard_1701 } from './17_winddancer_core/1701_WindBlade/1701Ability';
import { SwiftDashCard_1702 } from './17_winddancer_core/1702_SwiftDash/1702Ability';
import { WindSlashCard_1703 } from './17_winddancer_core/1703_WindSlash/1703Ability';
import { GaleSpinCard_1704 } from './17_winddancer_core/1704_GaleSpin/1704Ability';
import { WhirlingEdgeCard_1705 } from './17_winddancer_core/1705_WhirlingEdge/1705Ability';
import { registerArmoryContent } from './10_armory_core/register';

const cardDefs: CardDef[] = [
    ThrowKnifeCard,
    ThrowRockCard,
    ThrowChargedRockCard,
    DodgeCard,
    SlimeShotCard,
    DoublePunchCard,
    StrongPunchCard,
    SneakyPunchCard,
    ChargingPunchCard,
    PunchNEWCard,
    SwingStickCard,
    LaserSwordCard,
    DarkWolfBiteCard,
    HuskGraspCard,
    GaolersHookCard,
    ExecutionSlamCard,
    BulwarkCard,
    RearrangeCard_1401,
    ShardNovaCard_1402,
    CrystalVolleyCard_1403,
    CrystalRamCard_1404,
    BlinkCard_1405,
    MirrorSwapCard_1406,
    ConjureCrystalCard_1407,
    CrystalBurstCard_1408,
    CrystalGlideCard_1409,
    ForkedBoltCard_1410,
    CrystalLaserCard_1490,
    ThornFansCard_1601,
    LobSeedCard_1602,
    RunnerVineCard_1604,
    SnapBiteCard_1610,
    SpikeRingCard_1605,
    PinwheelCard_1607,
    BloomBurstCard_1608,
    PinwheelDoubledCard_1609,
    DrinkLightCard_1606,
    BoardMoveCard_1801,
    AlphaWolfClawCard,
    AlphaWolfSummonCard,
    BoarChargeCard,
    AlphaWolfChargeCard,
    AlphaWolfTripleChargeCard,
    AlphaWolfScratchCard,
    SwarmlingBiteCard,
    DisplacerBoltCard,
    FrenziedDisplacerBoltCard,
    LightEaterCard,
    PhantomDecoyCard,
    ThornStompCard,
    RaiseShieldCard,
    LaserShieldCard,
    ThrowTorchCard,
    PistolCard,
    SMGCard,
    ShotgunCard,
    ShiningBlockCard,
    BeastClawCard,
    ResurrectCard,
    ClawCard,
    SwingSwordCard,
    SwingBatPipeBatCard,
    AbsorptionShieldCard,
    EnergyBlastCard,
    ConeOfLightCard,
    ImpactConversionCard,
    BedrockScavengerCard,
    DeepResonanceCard,
    EarthernPunchCard,
    ShakingGroundCard,
    ShatterCard,
    FaultHarvestCard,
    SeismicGuardCard,
    StoneTombCard,
    RockSpikeCard,
    ImpactWallCard,
    RockWallCard,
    KnockCard,
    AnchoredTremorCard,
    StoneyPunchCard,
    DiggingClawsCard,
    EarthCoreThrowRockCard,
    GatherStoneCard,
    DogBiteCard,
    SicEmCard,
    OrderAttackCard,
    GuardCard,
    SpiritStormCard,
    FlingThornCommandCard_0714,
    DisplacementStrikeCard,
    BramblePatchCommandCard_0707,
    LightBlastCard,
    LightImbuementCard,
    ImbuedBatCard,
    GatherLightCard,
    ShieldOfLightCard,
    LayHandsCard,
    WordCommandCard,
    GravityLocusCard,
    ForcePushCard,
    GravityInversionCard,
    GravityShieldCard,
    EaseBurdensCard,
    SingularityCard_0907,
    CollapseCard,
    BloodMendCard_0301,
    BurstCard_0302,
    BloodShardCard_0304,
    BloodPactCard_0305,
    BloodyClawsCard_0306,
    IceClawsCard_1501,
    IceShardsCard_1502,
    FrozenFieldCard_1503,
    CreateSwordCard,
    ImprovisedSwordCard,
    ThrowSwordCard,
    DeployTurretCard,
    CreateMaceCard,
    ChargeMaceCard,
    WhirlCard,
    CreateShieldCard,
    ReleaseChargeCard,
    ThrowShieldCard,
    RepairPostCard,
    ArcBoltCard_1301,
    StaticStepCard_1302,
    ChainLightningCard_1303,
    ThunderclapCard_1304,
    WindBladeCard_1701,
    SwiftDashCard_1702,
    WindSlashCard_1703,
    GaleSpinCard_1704,
    WhirlingEdgeCard_1705,
];

// Group content the cards' abilities look up at cast time (idempotent; AbilityRegistry also calls it).
registerArmoryContent();

export const CARD_DEF_MAP: Map<string, CardDef> = new Map(cardDefs.map((c) => [c.abilityId, c]));

export function getCardDef(abilityId: string): CardDef | undefined {
    return CARD_DEF_MAP.get(abilityId);
}

export { asCardDefId };
export type { CardDef, CardDefId } from './types';
