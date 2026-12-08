use super::support;
use crate::error::Error;
use crate::object::{
    CoreData, DepositData, Object, ObjectData, ObjectType, Position, UnitData, UnitProperties,
};

#[test]
fn object_type_decodes_from_integers() {
    let kinds: Vec<ObjectType> = serde_json::from_str("[0,1,2,3,4]").unwrap();
    assert_eq!(
        kinds,
        [
            ObjectType::Core,
            ObjectType::Unit,
            ObjectType::Deposit,
            ObjectType::Wall,
            ObjectType::GemPile
        ]
    );
    assert!(serde_json::from_str::<ObjectType>("5").is_err());
    assert!(serde_json::from_str::<ObjectType>("-1").is_err());
    assert_eq!(serde_json::to_string(&ObjectType::GemPile).unwrap(), "4");
}

#[test]
fn position_serializes_as_x_y() {
    assert_eq!(
        serde_json::to_string(&Position::new(2, 3)).unwrap(),
        r#"{"x":2,"y":3}"#
    );
}

#[test]
fn typed_data_accessors() {
    let payloads = [
        (ObjectType::Unit, ObjectData::Unit(UnitData::default())),
        (ObjectType::Core, ObjectData::Core(CoreData::default())),
        (
            ObjectType::Deposit,
            ObjectData::Deposit(DepositData::default()),
        ),
        (
            ObjectType::GemPile,
            ObjectData::Deposit(DepositData::default()),
        ),
    ];
    for (kind, payload) in payloads {
        let get = |o: &Object| match kind {
            ObjectType::Unit => o.unit_data().map(|_| ()),
            ObjectType::Core => o.core_data().map(|_| ()),
            _ => o.deposit_data().map(|_| ()),
        };
        let valid = Object {
            data: payload.clone(),
            ..Object::new(7, kind, Position::default())
        };
        assert!(get(&valid).is_ok(), "{kind:?}");

        let wrong_type = Object {
            kind: ObjectType::Wall,
            data: payload.clone(),
            ..valid.clone()
        };
        assert!(
            matches!(get(&wrong_type), Err(Error::WrongObjectType(_))),
            "{kind:?}"
        );

        let missing = Object {
            data: ObjectData::Wall,
            ..valid.clone()
        };
        assert!(
            matches!(get(&missing), Err(Error::InvalidObjectData(_))),
            "{kind:?}"
        );

        let other = if kind == ObjectType::Unit {
            ObjectData::Core(CoreData::default())
        } else {
            ObjectData::Unit(UnitData::default())
        };
        let mismatched = Object {
            data: other,
            ..valid
        };
        assert!(
            matches!(get(&mismatched), Err(Error::InvalidObjectData(_))),
            "{kind:?}"
        );
    }
}

#[test]
fn option_accessors_follow_the_result_accessors() {
    let unit = support::unit(1, 0, 0, 1, UnitProperties::default());
    assert!(unit.unit().is_some() && unit.core().is_none() && unit.deposit().is_none());
    let pile = support::gem_pile(2, 0, 0, 1, 9);
    assert_eq!(pile.deposit().unwrap().gems, 9);
    assert!(support::wall(3, 0, 0, 1).deposit().is_none());
}

#[test]
fn predicates_have_go_semantics() {
    let mine = support::unit(1, 0, 0, 7, UnitProperties::default());
    let theirs = support::unit(2, 0, 0, 8, UnitProperties::default());
    let neutral = support::wall(3, 0, 0, 5);
    let dead = support::core(4, 0, 0, 7, 0);
    assert!(mine.is_alive() && !dead.is_alive());
    assert!(theirs.is_enemy(7) && !mine.is_enemy(7) && !neutral.is_enemy(7));
    assert!(mine.is_of_type(ObjectType::Unit) && !mine.is_of_type(ObjectType::Core));
    assert!(mine.is_friendly(7) && !theirs.is_friendly(7) && !neutral.is_friendly(7));
    assert!(dead.is_friendly(7), "dead cores are still friendly");
    // Friendliness is judged by the data, not by the top-level team id.
    let mut odd = mine.clone();
    odd.team_id = 8;
    assert!(odd.is_friendly(7));
}
