use super::support::{actions, game, queued, unit, wall};
use crate::actions::Actions;
use crate::close::{CloseHandle, Shared};
use crate::error::Error;
use crate::object::{Object, Position, UnitProperties};
use serde_json::json;

fn plain_unit(id: u32) -> Object {
    unit(id, 0, 0, 1, UnitProperties::default())
}

#[test]
fn action_json_shapes() {
    let mut act = actions(4);
    let u = plain_unit(7);
    act.create_unit("Scout", &["mobility", "vision"]).unwrap();
    act.create_unit("", &["combat"]).unwrap();
    act.create_unit("Bare", &[]).unwrap();
    act.move_unit(&u, Position::new(2, 3)).unwrap();
    act.attack(&u, &wall(9, 1, 1, 5)).unwrap();
    act.transfer_gems(&u, Position::new(2, 3), 5).unwrap();
    assert_eq!(
        queued(&mut act),
        vec![
            json!({"type": "create", "name": "Scout", "components": ["mobility", "vision"]}),
            json!({"type": "create", "name": null, "components": ["combat"]}),
            json!({"type": "create", "name": "Bare", "components": []}),
            json!({"type": "move", "unit_id": 7, "x": 2, "y": 3}),
            json!({"type": "attack", "unit_id": 7, "target_id": 9}),
            json!({"type": "transfer_gems", "source_id": 7, "x": 2, "y": 3, "amount": 5}),
        ]
    );
    assert!(
        queued(&mut act).is_empty(),
        "taking the packet empties the queue"
    );
}

#[test]
fn input_errors_do_not_queue() {
    let mut act = actions(4);
    let u = plain_unit(1);
    let w = wall(2, 0, 0, 1);
    let outside = Position::new(4, 0);
    let g = game(4, vec![u.clone(), w.clone()]);

    assert!(matches!(
        act.move_unit(&w, Position::default()),
        Err(Error::WrongObjectType(_))
    ));
    assert!(matches!(
        act.move_unit(&u, outside),
        Err(Error::InvalidPosition { x: 4, y: 0 })
    ));
    assert!(matches!(act.attack(&w, &u), Err(Error::WrongObjectType(_))));
    assert!(matches!(
        act.transfer_gems(&w, Position::default(), 1),
        Err(Error::WrongObjectType(_))
    ));
    assert!(matches!(
        act.transfer_gems(&u, outside, 1),
        Err(Error::InvalidPosition { .. })
    ));
    assert!(matches!(
        act.travel(&g, &w, Position::default(), None),
        Err(Error::WrongObjectType(_))
    ));
    let no_payload = Object::new(3, crate::object::ObjectType::Unit, Position::default());
    let no_payload = Object {
        data: crate::object::ObjectData::Wall,
        ..no_payload
    };
    assert!(matches!(
        act.travel(&g, &no_payload, Position::default(), None),
        Err(Error::InvalidObjectData(_))
    ));
    assert!(matches!(
        act.travel(&g, &u, outside, None),
        Err(Error::InvalidPosition { .. })
    ));
    assert!(queued(&mut act).is_empty());
}

#[test]
fn gameplay_validation_is_left_to_the_server() {
    // Foreign, cooling down, empty-handed and far from the target.
    let mut act = actions(4);
    let mut foreign = unit(7, 0, 0, 2, UnitProperties::default());
    if let crate::object::ObjectData::Unit(d) = &mut foreign.data {
        d.action_cooldown = 10;
    }
    let target = super::support::core(8, 3, 3, 1, 5);
    let g = game(4, vec![foreign.clone(), target.clone()]);
    act.move_unit(&foreign, target.pos).unwrap();
    act.attack(&foreign, &target).unwrap();
    act.transfer_gems(&foreign, target.pos, 100).unwrap();
    act.transfer_gems(&target, foreign.pos, 100).unwrap();
    act.create_unit("Invalid design", &["unknown-component"])
        .unwrap();
    act.travel(&g, &foreign, Position::new(1, 0), None).unwrap();
    assert_eq!(queued(&mut act).len(), 6);
}

#[test]
fn travel_queues_move_attack_or_nothing_and_records_the_path() {
    let u = unit(
        1,
        0,
        0,
        1,
        UnitProperties {
            damage_object: 10,
            ..UnitProperties::default()
        },
    );
    let w = wall(2, 1, 0, 10);
    let friend = unit(3, 0, 1, 1, UnitProperties::default());
    let g = game(3, vec![u.clone(), w.clone(), friend.clone()]);

    let mut act = actions(3);
    act.travel(&g, &u, Position::new(2, 0), None).unwrap();
    assert_eq!(
        queued(&mut act),
        vec![json!({"type": "attack", "unit_id": 1, "target_id": 2})]
    );

    // Pass occupant: wait without any action.
    let mut act = actions(3);
    act.travel(&g, &u, Position::new(0, 2), None).unwrap();
    assert!(queued(&mut act).is_empty(), "friendly occupant: wait");
    let (_, debug) = {
        let mut act = actions(3);
        act.travel(&g, &u, Position::new(2, 0), None).unwrap();
        act.take_packet()
    };
    assert_eq!(debug.len(), 1);
    assert_eq!(debug[0].object_id, 1);
    assert_eq!(
        debug[0].object_path,
        [Position::new(1, 0), Position::new(2, 0)]
    );
}

#[test]
fn travel_moves_onto_an_empty_tile() {
    let u = plain_unit(1);
    let g = game(3, vec![u.clone()]);
    let mut act = actions(3);
    act.travel(&g, &u, Position::new(2, 0), None).unwrap();
    assert_eq!(
        queued(&mut act),
        vec![json!({"type": "move", "unit_id": 1, "x": 1, "y": 0})]
    );
    // Already there: nothing.
    act.travel(&g, &u, u.pos, None).unwrap();
    assert!(queued(&mut act).is_empty());
}

#[test]
fn debug_text_and_path_end_up_in_the_packet() {
    let mut act = actions(3);
    let u = plain_unit(7);
    act.add_object_info(&u, "run 1\n");
    act.add_object_info(&u, "again\n");
    act.add_object_path_step(&u, Position::new(2, 1));
    let (actions_out, debug) = act.take_packet();
    assert!(actions_out.is_empty());
    assert_eq!(debug.len(), 1);
    assert_eq!(debug[0].object_info, "run 1\nagain\n");
    assert_eq!(debug[0].object_path, [Position::new(2, 1)]);
}

#[test]
fn closed_clients_reject_actions_and_ignore_debug() {
    let shared = Shared::new(None);
    let mut act = Actions::new(shared.clone());
    act.set_grid_size(4);
    let u = plain_unit(1);
    let g = game(4, vec![u.clone()]);
    shared.finish();
    assert!(matches!(
        act.create_unit("t", &[]),
        Err(Error::ClientUnavailable)
    ));
    assert!(matches!(
        act.move_unit(&u, Position::default()),
        Err(Error::ClientUnavailable)
    ));
    assert!(matches!(act.attack(&u, &u), Err(Error::ClientUnavailable)));
    assert!(matches!(
        act.transfer_gems(&u, Position::default(), 1),
        Err(Error::ClientUnavailable)
    ));
    assert!(matches!(
        act.travel(&g, &u, Position::default(), None),
        Err(Error::ClientUnavailable)
    ));
    act.add_object_info(&u, "ignored");
    act.add_object_path_step(&u, Position::default());
    let (queue, debug) = act.take_packet();
    assert!(queue.is_empty() && debug.is_empty());
}

#[test]
fn close_without_a_game_is_unavailable() {
    let handle = CloseHandle::new(Shared::new(None));
    assert!(matches!(handle.close(), Err(Error::ClientUnavailable)));
}
