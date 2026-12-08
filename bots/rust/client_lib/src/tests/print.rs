use super::support::{core, game, gem_pile, unit, wall};
use crate::object::{ObjectData, UnitProperties};
use crate::print::object_text;

#[test]
fn field_marks_own_objects_in_upper_case() {
    let mut g = game(
        3,
        vec![
            core(1, 0, 0, 1, 5),
            core(2, 2, 2, 2, 5),
            unit(3, 1, 0, 1, UnitProperties::default()),
            unit(4, 1, 1, 2, UnitProperties::default()),
            wall(5, 0, 2, 1),
            gem_pile(6, 2, 0, 1, 3),
            wall(7, 9, 9, 1),
        ],
    );
    g.elapsed_ticks = 12;
    assert_eq!(g.field_text(), "Tick: 12\nC U G\n. u .\nW . c\n");
}

#[test]
fn field_without_config() {
    assert_eq!(game(0, vec![]).field_text(), "Game config not loaded\n");
}

#[test]
fn object_text_formats() {
    let mut u = unit(7, 1, 2, 3, UnitProperties::default());
    if let ObjectData::Unit(d) = &mut u.data {
        d.name = "Ada".into();
        d.components = vec!["combat".into(), "armor".into()];
        d.gems = 4;
        d.action_cooldown = -2;
    }
    assert_eq!(
        object_text(&u),
        "ID: 7\nType: Unit\nPosition: (1, 2)\nHP: 10\nName: Ada\nTeam ID: 3\nGems: 4\nAction Cooldown: -2\nComponents: combat, armor\n"
    );
    assert_eq!(
        object_text(&core(1, 0, 0, 2, 50)),
        "ID: 1\nType: Core\nPosition: (0, 0)\nHP: 50\nTeam ID: 2\nGems: 0\nSpawn Cooldown: 0\n"
    );
    assert_eq!(
        object_text(&gem_pile(2, 3, 4, 1, 9)),
        "ID: 2\nType: GemPile\nPosition: (3, 4)\nHP: 1\nGems: 9\n"
    );
    assert_eq!(
        object_text(&wall(3, 0, 1, 7)),
        "ID: 3\nType: Wall\nPosition: (0, 1)\nHP: 7\n"
    );
}

#[test]
fn config_text_lists_components() {
    let mut g = game(20, vec![]);
    g.config.idle_income = 5;
    g.config.max_unit_standing_cooldown = 3;
    g.config.components.max_components_per_unit = 4;
    g.config
        .components
        .components
        .push(crate::config::Component {
            id: "combat".into(),
            cost: 7,
            ..Default::default()
        });
    assert_eq!(
        g.config_text(),
        "Game Config:\n  Grid Size: 20\n  Idle Income: 5\n  Max Unit Standing Cooldown: 3\n  Components Per Unit: 4\n  Component combat (cost 7)\n"
    );
}
