use crate::packet::{Action, ClientPacket, Login};
use serde_json::{json, Value};

fn to_value(action: &Action) -> Value {
    serde_json::to_value(action).unwrap()
}

#[test]
fn action_json_matches_server_protocol() {
    let create = Action::Create {
        name: Some("Scout".into()),
        components: vec!["mobility".into(), "vision".into()],
    };
    assert_eq!(
        to_value(&create),
        json!({"type": "create", "name": "Scout", "components": ["mobility", "vision"]})
    );
    let generated = Action::Create {
        name: None,
        components: vec!["combat".into()],
    };
    assert_eq!(
        to_value(&generated),
        json!({"type": "create", "name": null, "components": ["combat"]})
    );
    let bare = Action::Create {
        name: None,
        components: vec![],
    };
    assert_eq!(
        to_value(&bare),
        json!({"type": "create", "name": null, "components": []})
    );
    assert_eq!(
        to_value(&Action::Move {
            unit_id: 7,
            x: 2,
            y: 3
        }),
        json!({"type": "move", "unit_id": 7, "x": 2, "y": 3})
    );
    assert_eq!(
        to_value(&Action::Attack {
            unit_id: 7,
            target_id: 9
        }),
        json!({"type": "attack", "unit_id": 7, "target_id": 9})
    );
    assert_eq!(
        to_value(&Action::TransferGems {
            source_id: 7,
            amount: 5,
            x: 2,
            y: 3
        }),
        json!({"type": "transfer_gems", "source_id": 7, "x": 2, "y": 3, "amount": 5})
    );
}

#[test]
fn field_order_matches_the_go_client() {
    let text = serde_json::to_string(&Action::TransferGems {
        source_id: 7,
        amount: 5,
        x: 2,
        y: 3,
    });
    assert_eq!(
        text.unwrap(),
        r#"{"type":"transfer_gems","source_id":7,"amount":5,"x":2,"y":3}"#
    );
    let login = Login {
        id: 3,
        password: "42",
        name: "Round Trip",
    };
    assert_eq!(
        serde_json::to_string(&login).unwrap(),
        r#"{"id":3,"password":"42","name":"Round Trip"}"#
    );
}

#[test]
fn empty_packet_has_empty_arrays() {
    let packet = ClientPacket {
        actions: &[],
        debug_data: &[],
    };
    assert_eq!(
        serde_json::to_string(&packet).unwrap(),
        r#"{"actions":[],"debug_data":[]}"#
    );
}
