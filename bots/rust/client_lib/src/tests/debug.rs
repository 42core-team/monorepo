use crate::debug::DebugData;
use crate::object::Position;
use serde_json::json;

#[test]
fn entries_are_per_object_and_concatenate_text() {
    let mut data = DebugData::default();
    data.add_info(7, "first\n");
    data.add_info(8, "other\n");
    data.add_info(7, "second\n");
    let entries = data.take();
    assert_eq!(entries.len(), 2);
    assert_eq!(entries[0].object_id, 7);
    assert_eq!(entries[0].object_info, "first\nsecond\n");
    assert!(data.take().is_empty(), "take empties the collection");
}

#[test]
fn json_omits_empty_path_and_lists_steps_in_order() {
    let mut data = DebugData::default();
    data.add_info(1, "hello");
    data.add_path_step(2, Position::new(1, 2));
    data.add_path_step(2, Position::new(3, 4));
    let value = serde_json::to_value(data.take()).unwrap();
    assert_eq!(
        value,
        json!([
            {"object_id": 1, "object_info": "hello"},
            {"object_id": 2, "object_info": "", "object_path": [{"x": 1, "y": 2}, {"x": 3, "y": 4}]}
        ])
    );
}
