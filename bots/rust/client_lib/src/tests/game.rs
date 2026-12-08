use super::support::{core, game, unit, wall};
use crate::game::Game;
use crate::object::{ObjectData, ObjectType, Position, UnitProperties};

fn named_unit(id: u32, team: u32, name: &str) -> crate::object::Object {
    let mut obj = unit(id, 0, 0, team, UnitProperties::default());
    if let ObjectData::Unit(data) = &mut obj.data {
        data.name = name.to_string();
    }
    obj
}

#[test]
fn units_by_name_returns_only_own_units() {
    let mut g = game(
        4,
        vec![
            named_unit(1, 7, "Miner"),
            named_unit(2, 8, "Miner"),
            named_unit(3, 7, "Scout"),
        ],
    );
    g.my_team_id = 7;
    let miners = g.units_by_name("Miner");
    assert_eq!(miners.len(), 1);
    assert_eq!(miners[0].id, 1);
    assert_eq!(g.units_by_name_count("Miner"), 1);
    assert!(g.units_by_name("").is_empty());
    assert_eq!(g.units_by_name_count(""), 0);
}

#[test]
fn none_predicate_counts_everything() {
    let g = game(4, vec![wall(1, 0, 0, 1), wall(2, 1, 0, 1)]);
    assert_eq!(g.objects_filter_count(None), 2);
    assert_eq!(g.objects_filter_count(Some(&|o| o.id == 2)), 1);
    assert_eq!(g.objects_filter(|o| o.id == 2).len(), 1);
}

#[test]
fn distance_is_manhattan() {
    let g = Game::default();
    let d =
        |a: (u32, u32), b: (u32, u32)| g.distance(Position::new(a.0, a.1), Position::new(b.0, b.1));
    assert_eq!(d((3, 4), (3, 4)), 0);
    assert_eq!(d((1, 7), (4, 2)), 8);
    assert_eq!(d((4, 2), (1, 7)), 8);
    assert_eq!(d((u32::MAX, u32::MAX), (0, 0)), 2 * u64::from(u32::MAX));
}

#[test]
fn nearest_object_ties_go_to_the_first_in_order() {
    let g = game(
        5,
        vec![wall(1, 3, 0, 1), wall(2, 0, 3, 1), wall(3, 1, 0, 1)],
    );
    let nearest = g.nearest_object(Position::new(0, 0), |_| true).unwrap();
    assert_eq!(nearest.id, 3);
    let tie = g
        .nearest_object(Position::new(0, 0), |o| o.id != 3)
        .unwrap();
    assert_eq!(tie.id, 1, "equal distance 3: first in order wins");
    assert!(g.nearest_object(Position::new(0, 0), |_| false).is_none());
}

#[test]
fn pos_validity() {
    let g = game(3, vec![]);
    assert!(g.is_pos_valid(Position::new(2, 2)));
    assert!(!g.is_pos_valid(Position::new(3, 0)));
    assert!(!g.is_pos_valid(Position::new(0, 3)));
}

#[test]
fn object_at_pos_first_object_wins_and_ignores_off_board() {
    let mut g = game(
        3,
        vec![wall(1, 1, 2, 1), wall(2, 1, 2, 1), wall(3, 5, 0, 1)],
    );
    assert_eq!(g.object_at_pos(Position::new(1, 2)).unwrap().id, 1);
    assert!(g.object_at_pos(Position::new(0, 0)).is_none());
    assert!(g.object_at_pos(Position::new(5, 0)).is_none());

    g.objects = vec![wall(2, 1, 2, 1)];
    assert_eq!(
        g.object_at_pos(Position::new(1, 2)).unwrap().id,
        2,
        "length change falls back to a scan"
    );
    g.reindex();
    g.objects[0].pos = Position::new(2, 2);
    g.reindex();
    assert_eq!(g.object_at_pos(Position::new(2, 2)).unwrap().id, 2);
    assert!(g.object_at_pos(Position::new(1, 2)).is_none());
}

#[test]
fn object_by_id() {
    let g = game(3, vec![wall(4, 0, 0, 1), core(9, 1, 1, 1, 5)]);
    assert_eq!(g.object_by_id(9).unwrap().kind, ObjectType::Core);
    assert!(g.object_by_id(10).is_none());
}

#[test]
fn object_at_pos_falls_back_to_a_scan_when_the_index_is_stale() {
    let mut g = game(
        3,
        vec![wall(1, 0, 0, 1), wall(2, 1, 2, 1), wall(3, 1, 2, 1)],
    );
    // Same length, so the index looks fresh, but object 1 moved onto the tile
    // that the index maps to object 2 and object 2 moved away.
    g.objects[1].pos = Position::new(2, 2);
    g.objects[0].pos = Position::new(1, 2);
    g.objects[2].pos = Position::new(1, 2);
    assert_eq!(g.object_at_pos(Position::new(1, 2)).unwrap().id, 1);
}
