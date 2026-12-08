use super::support::{game, gem_pile, unit, wall};
use crate::object::{Object, ObjectData, Position, UnitProperties};
use crate::travel::{
    default_for_object, default_tile_travelability, make_plan, TileTravelability, TravelAction,
};

fn props(f: impl FnOnce(&mut UnitProperties)) -> UnitProperties {
    let mut p = UnitProperties::default();
    f(&mut p);
    p
}

fn unit_data_mut(obj: &mut Object) -> &mut crate::object::UnitData {
    match &mut obj.data {
        ObjectData::Unit(d) => d,
        _ => panic!("not a unit"),
    }
}

#[test]
fn default_attacks_cheaper_obstacle_and_builds_the_path() {
    let u = unit(1, 0, 0, 1, props(|p| p.damage_object = 10));
    let w = wall(2, 1, 0, 10);
    let g = game(3, vec![u.clone(), w.clone()]);
    let plan = make_plan(&g, &u, Position::new(2, 0), None).unwrap();
    assert_eq!(plan.path, [Position::new(1, 0), Position::new(2, 0)]);
    assert_eq!(plan.obstacle.map(|o| o.id), Some(2));
    assert_eq!(plan.action, TravelAction::Attack);
}

#[test]
fn default_waits_for_a_friendly_unit() {
    let u = unit(1, 0, 0, 1, props(|p| p.damage_unit = 10));
    let friendly = unit(2, 1, 0, 1, UnitProperties::default());
    let g = game(3, vec![u.clone(), friendly]);
    let plan = make_plan(&g, &u, Position::new(2, 0), None).unwrap();
    assert_eq!(plan.path[0], Position::new(1, 0));
    assert_eq!(plan.obstacle.map(|o| o.id), Some(2));
    assert_eq!(plan.action, TravelAction::Pass);
}

#[test]
fn custom_policy_separates_pass_attack_and_block() {
    let u = unit(1, 0, 0, 1, UnitProperties::default());
    let friendly = unit(2, 1, 0, 1, UnitProperties::default());
    let g = game(2, vec![u.clone(), friendly.clone()]);
    let attack = |_: Position, _: &Object| TileTravelability {
        weight: 1,
        action: TravelAction::Attack,
    };
    let plan = make_plan(&g, &u, friendly.pos, Some(&attack)).unwrap();
    assert_eq!(plan.obstacle.map(|o| o.id), Some(2));
    assert_eq!(plan.action, TravelAction::Attack);

    let block_target = |pos: Position, _: &Object| {
        if pos == friendly.pos {
            TileTravelability {
                weight: 0,
                action: TravelAction::Block,
            }
        } else {
            TileTravelability {
                weight: 1,
                action: TravelAction::Pass,
            }
        }
    };
    // The destination is blocked: travel heads for the closest reachable tile,
    // which is the start tile itself, so there is nothing to do.
    assert!(make_plan(&g, &u, friendly.pos, Some(&block_target)).is_none());
}

#[test]
fn unreachable_target_heads_for_the_closest_reachable_tile() {
    // A wall of blocked tiles at x == 1 splits the 3x3 board.
    let u = unit(1, 0, 0, 1, UnitProperties::default());
    let g = game(3, vec![u.clone()]);
    let policy = |pos: Position, _: &Object| {
        if pos.x == 1 {
            TileTravelability {
                weight: 0,
                action: TravelAction::Block,
            }
        } else {
            TileTravelability {
                weight: 1,
                action: TravelAction::Pass,
            }
        }
    };
    let plan = make_plan(&g, &u, Position::new(2, 2), Some(&policy)).unwrap();
    assert_eq!(*plan.path.last().unwrap(), Position::new(0, 2));
}

#[test]
fn no_plan_at_target_off_board_or_for_non_units() {
    let u = unit(1, 0, 0, 1, UnitProperties::default());
    let w = wall(2, 1, 1, 5);
    let g = game(2, vec![u.clone(), w.clone()]);
    assert!(make_plan(&g, &u, u.pos, None).is_none());
    assert!(make_plan(&g, &u, Position::new(5, 5), None).is_none());
    assert!(make_plan(&g, &w, Position::new(0, 0), None).is_none());
}

#[test]
fn plans_during_positive_cooldown() {
    let mut u = unit(1, 0, 0, 1, UnitProperties::default());
    unit_data_mut(&mut u).action_cooldown = 1;
    let g = game(2, vec![u.clone()]);
    assert!(make_plan(&g, &u, Position::new(1, 0), None).is_some());
}

#[test]
fn full_gem_carrier_cannot_enter_a_gem_pile() {
    let mut u = unit(1, 0, 0, 1, props(|p| p.max_gems = 5));
    unit_data_mut(&mut u).gems = 5;
    let pile = gem_pile(2, 1, 0, 1, 10);
    let g = game(2, vec![u.clone(), pile.clone()]);
    assert_eq!(
        default_tile_travelability(&g, pile.pos, &u).action,
        TravelAction::Block
    );
    unit_data_mut(&mut u).gems = 4;
    let t = default_for_object(Some(&pile), &u);
    assert_eq!(
        t,
        TileTravelability {
            weight: 2,
            action: TravelAction::Attack
        }
    );
    let no_capacity = unit(1, 0, 0, 1, UnitProperties::default());
    assert_eq!(
        default_for_object(Some(&pile), &no_capacity).action,
        TravelAction::Block
    );
}

#[test]
fn default_weights() {
    let u = unit(
        1,
        0,
        0,
        1,
        props(|p| {
            p.damage_core = 3;
            p.damage_unit = 10;
            p.damage_object = 4;
        }),
    );
    assert_eq!(
        default_for_object(None, &u),
        TileTravelability {
            weight: 1,
            action: TravelAction::Pass
        }
    );

    // Friendly units: cooldown + 1, or 2 when ready.
    let mut friend = unit(2, 1, 0, 1, UnitProperties::default());
    assert_eq!(default_for_object(Some(&friend), &u).weight, 2);
    unit_data_mut(&mut friend).action_cooldown = 5;
    assert_eq!(default_for_object(Some(&friend), &u).weight, 6);
    unit_data_mut(&mut friend).action_cooldown = -3;
    assert_eq!(default_for_object(Some(&friend), &u).weight, 2);
    // Friendly cores block.
    let own_core = super::support::core(3, 1, 0, 1, 50);
    assert_eq!(
        default_for_object(Some(&own_core), &u).action,
        TravelAction::Block
    );

    // Enemy core: ceil(10 / 3) + 1.
    let enemy_core = super::support::core(4, 1, 0, 2, 10);
    assert_eq!(
        default_for_object(Some(&enemy_core), &u),
        TileTravelability {
            weight: 5,
            action: TravelAction::Attack
        }
    );
    // Walls use damage_object: ceil(10 / 4) + 1.
    assert_eq!(default_for_object(Some(&wall(5, 1, 0, 10)), &u).weight, 4);
    // A unit that cannot damage the object is blocked.
    let harmless = unit(6, 0, 0, 1, UnitProperties::default());
    assert_eq!(
        default_for_object(Some(&wall(5, 1, 0, 10)), &harmless).action,
        TravelAction::Block
    );
}

#[test]
fn damage_reduction_is_rounded_clamped_and_at_least_one() {
    let attacker = unit(1, 0, 0, 1, props(|p| p.damage_unit = 10));
    let mut enemy = unit(2, 1, 0, 2, UnitProperties::default());
    enemy.hp = 10;
    let weight = |reduction: i32, enemy: &mut Object, attacker: &Object| {
        unit_data_mut(enemy).properties.damage_reduction_percent = reduction;
        default_for_object(Some(enemy), attacker).weight
    };
    assert_eq!(weight(0, &mut enemy, &attacker), 2); // 10 dmg -> 1 attack + 1
    assert_eq!(weight(25, &mut enemy, &attacker), 3); // (10*75+50)/100 = 8 -> 2 attacks + 1
    assert_eq!(weight(100, &mut enemy, &attacker), 11); // reduced to 0, minimum 1 -> 10 + 1
    assert_eq!(weight(250, &mut enemy, &attacker), 11, "clamped to 100");
    assert_eq!(weight(-50, &mut enemy, &attacker), 2, "clamped to 0");
}

#[test]
fn weights_saturate() {
    let u = unit(1, 0, 0, 1, props(|p| p.damage_object = 1));
    let mut huge = wall(2, 1, 0, u32::MAX);
    assert_eq!(default_for_object(Some(&huge), &u).weight, u32::MAX);
    huge.hp = u32::MAX - 1;
    assert_eq!(default_for_object(Some(&huge), &u).weight, u32::MAX);
    let mut friend = unit(3, 1, 0, 1, UnitProperties::default());
    unit_data_mut(&mut friend).action_cooldown = i32::MAX;
    assert_eq!(
        default_for_object(Some(&friend), &u).weight,
        i32::MAX as u32 + 1
    );
}

#[test]
fn route_prefers_the_cheaper_way_around() {
    // A strong wall in the middle of a 3x3 board: going around costs 4 steps,
    // attacking costs 100 + 1 plus the remaining steps.
    let u = unit(1, 0, 1, 1, props(|p| p.damage_object = 1));
    let w = wall(2, 1, 1, 100);
    let g = game(3, vec![u.clone(), w]);
    let plan = make_plan(&g, &u, Position::new(2, 1), None).unwrap();
    assert_eq!(plan.path.len(), 4);
    assert!(plan.obstacle.is_none());
}
