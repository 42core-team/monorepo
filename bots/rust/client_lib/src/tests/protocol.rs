use super::support::{game, wall};
use crate::error::Error;
use crate::game::Game;
use crate::object::{ObjectType, Position};
use crate::protocol::GameTick;

fn apply(g: &mut Game, line: &str) -> Result<(), Error> {
    GameTick::parse(line)?.apply_to(g)
}

#[test]
fn decodes_the_current_unit_model_and_diffs() {
    let mut g = Game::default();
    apply(&mut g, r#"{"tick":10,"objects":[{"properties":{"damageObject":8,"maxGems":30,"gemsPerCooldownStep":5,"damageReductionPercent":25},"components":["combat","armor"],"name":"Ada","ActionCooldown":-2,"gems":4,"teamId":3,"hp":19,"y":2,"x":1,"type":1,"id":7}],"errors":[]}"#).unwrap();
    assert_eq!((g.elapsed_ticks, g.objects.len()), (10, 1));
    let unit = &g.objects[0];
    let data = unit.unit_data().unwrap();
    assert_eq!(unit.hp, 19);
    assert_eq!(unit.pos, Position::new(1, 2));
    assert_eq!(unit.team_id, 3);
    assert_eq!(data.team_id, 3);
    assert_eq!(data.action_cooldown, -2);
    assert_eq!(data.name, "Ada");
    assert_eq!(data.properties.damage_object, 8);
    assert_eq!(data.properties.damage_reduction_percent, 25);
    assert_eq!(data.components.len(), 2);

    apply(&mut g, r#"{"tick":11,"objects":[{"id":7,"ActionCooldown":-3,"gems":6,"properties":{"maxGems":40}}],"errors":[]}"#).unwrap();
    let data = g.objects[0].unit_data().unwrap();
    assert_eq!((data.action_cooldown, data.gems), (-3, 6));
    assert_eq!(data.name, "Ada", "omitted fields are kept");
    assert_eq!(data.properties.damage_object, 8);
    assert_eq!(data.properties.max_gems, 40);
    assert_eq!(data.properties.gems_per_cooldown_step, 5);

    apply(
        &mut g,
        r#"{"tick":12,"objects":[{"id":7,"state":"dead"}],"errors":[]}"#,
    )
    .unwrap();
    assert!(g.objects.is_empty());
}

#[test]
fn empty_components_array_replaces_the_list() {
    let mut g = Game::default();
    apply(
        &mut g,
        r#"{"tick":1,"objects":[{"id":1,"type":1,"components":["a"]}]}"#,
    )
    .unwrap();
    apply(&mut g, r#"{"tick":2,"objects":[{"id":1,"components":[]}]}"#).unwrap();
    assert!(g.objects[0].unit_data().unwrap().components.is_empty());
}

#[test]
fn new_objects_are_appended_in_server_order() {
    let mut g = Game::default();
    apply(
        &mut g,
        r#"{"tick":1,"objects":[{"id":5,"type":3},{"id":2,"type":3}]}"#,
    )
    .unwrap();
    apply(
        &mut g,
        r#"{"tick":2,"objects":[{"id":9,"type":2,"gems":3}]}"#,
    )
    .unwrap();
    let ids: Vec<u32> = g.objects.iter().map(|o| o.id).collect();
    assert_eq!(ids, [5, 2, 9]);
    assert_eq!(g.objects[2].deposit().unwrap().gems, 3);
}

#[test]
fn server_errors_do_not_stop_updates() {
    let mut g = Game::default();
    let line =
        r#"{"tick":5,"objects":[],"errors":["unit is on action cooldown","insufficient gems"]}"#;
    apply(&mut g, line).unwrap();
    assert_eq!(g.elapsed_ticks, 5);
    apply(&mut g, r#"{"tick":6}"#).unwrap();
    assert_eq!(g.elapsed_ticks, 6);
    apply(&mut g, r#"{"tick":7,"objects":null,"errors":null}"#).unwrap();
    assert_eq!(g.elapsed_ticks, 7);
}

#[test]
fn new_object_without_type_is_an_error() {
    let mut g = Game::default();
    let result = apply(&mut g, r#"{"tick":1,"objects":[{"id":1,"hp":3}]}"#);
    assert!(matches!(result, Err(Error::InvalidObjectData(m)) if m.contains("no type")));
    assert!(g.objects.is_empty());
}

#[test]
fn unknown_object_type_is_an_error() {
    let mut g = Game::default();
    let line = r#"{"tick":1,"objects":[{"id":1,"type":99}]}"#;
    assert!(matches!(
        apply(&mut g, line),
        Err(Error::InvalidObjectData(_))
    ));
    assert!(g.objects.is_empty());
    g.objects = vec![wall(1, 0, 0, 1)];
    assert!(matches!(
        apply(&mut g, line),
        Err(Error::InvalidObjectData(_))
    ));
}

#[test]
fn mismatched_existing_payload_is_an_error() {
    let mut g = game(4, vec![wall(1, 0, 0, 1)]);
    g.objects[0].kind = ObjectType::Unit;
    let result = apply(&mut g, r#"{"tick":2,"objects":[{"id":1}]}"#);
    assert!(matches!(result, Err(Error::InvalidObjectData(_))));
}

#[test]
fn walls_are_accepted() {
    let mut g = Game::default();
    apply(
        &mut g,
        r#"{"tick":1,"objects":[{"id":1,"type":3,"x":2,"y":4,"hp":5}]}"#,
    )
    .unwrap();
    assert_eq!(g.objects[0].kind, ObjectType::Wall);
    assert_eq!(g.objects[0].hp, 5);
}

#[test]
fn cooldowns_are_not_decremented_locally() {
    let mut g = Game::default();
    apply(
        &mut g,
        r#"{"tick":1,"objects":[{"id":1,"type":1,"ActionCooldown":4}]}"#,
    )
    .unwrap();
    apply(&mut g, r#"{"tick":2,"objects":[]}"#).unwrap();
    assert_eq!(g.objects[0].unit_data().unwrap().action_cooldown, 4);
}

#[test]
fn position_index_follows_updates() {
    let mut g = Game::default();
    g.config.grid_size = 4;
    apply(&mut g, r#"{"tick":1,"objects":[{"id":1,"type":3,"x":0,"y":0,"hp":5},{"id":2,"type":3,"x":2,"y":2,"hp":5}]}"#).unwrap();
    apply(
        &mut g,
        r#"{"tick":2,"objects":[{"id":1,"x":1,"y":0},{"id":2,"state":"dead"}]}"#,
    )
    .unwrap();
    assert_eq!(g.object_at_pos(Position::new(1, 0)).unwrap().id, 1);
    assert!(g.object_at_pos(Position::new(0, 0)).is_none());
    assert!(g.object_at_pos(Position::new(2, 2)).is_none());
}

#[test]
fn malformed_values_fail_to_parse() {
    assert!(matches!(
        GameTick::parse("{bad json}"),
        Err(Error::Protocol { .. })
    ));
    assert!(GameTick::parse(r#"{"tick":-1}"#).is_err());
    assert!(GameTick::parse(r#"{"tick":1,"objects":[{"id":1,"hp":"x"}]}"#).is_err());
}

#[test]
fn negative_hp_of_a_dead_core_saturates_to_zero() {
    let mut g = Game::default();
    apply(
        &mut g,
        r#"{"tick":1,"objects":[{"id":2,"type":0,"hp":50,"teamId":2}]}"#,
    )
    .unwrap();
    apply(&mut g, r#"{"tick":2,"objects":[{"id":2,"hp":-2}]}"#).unwrap();
    assert_eq!(g.objects[0].hp, 0);
    assert!(!g.objects[0].is_alive());
    g.my_team_id = 1;
    apply(
        &mut g,
        r#"{"tick":3,"objects":[{"id":1,"type":0,"hp":10,"teamId":1}]}"#,
    )
    .unwrap();
    assert!(crate::result::is_game_over(&g));
    assert_eq!(crate::result::result_message(&g), "Game over! You won!");
}

#[test]
fn negative_and_huge_values_saturate() {
    let mut g = Game::default();
    apply(&mut g, r#"{"tick":1,"objects":[{"id":1,"type":1,"hp":-1,"gems":-5,"ActionCooldown":4294967295,"properties":{"damageUnit":-3,"baseActionCooldown":-7,"maxGems":99999999999,"damageReductionPercent":-99999999999}}]}"#).unwrap();
    let unit = &g.objects[0];
    let data = unit.unit_data().unwrap();
    assert_eq!(unit.hp, 0);
    assert_eq!(data.gems, 0);
    assert_eq!(data.action_cooldown, i32::MAX);
    assert_eq!(data.properties.damage_unit, 0);
    assert_eq!(data.properties.base_action_cooldown, -7);
    assert_eq!(data.properties.max_gems, u32::MAX);
    assert_eq!(data.properties.damage_reduction_percent, i32::MIN);
}

#[test]
fn negative_cooldown_is_kept() {
    let mut g = Game::default();
    apply(
        &mut g,
        r#"{"tick":1,"objects":[{"id":1,"type":1,"ActionCooldown":-2000000000000}]}"#,
    )
    .unwrap();
    assert_eq!(g.objects[0].unit_data().unwrap().action_cooldown, i32::MIN);
}

#[test]
fn objects_without_id_are_skipped() {
    let mut g = Game::default();
    apply(
        &mut g,
        r#"{"tick":1,"objects":[{"hp":3},{"id":2,"type":3}]}"#,
    )
    .unwrap();
    assert_eq!(g.objects.len(), 1);
}
