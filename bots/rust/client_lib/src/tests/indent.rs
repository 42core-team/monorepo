use crate::indent::indent_json;

#[test]
fn indents_like_go_and_keeps_key_order() {
    let input = r#"{"tick":1,"objects":[{"id":1,"z":"a,b:{\"}"}],"errors":[],"o":{}}"#;
    let expected = "{\n  \"tick\": 1,\n  \"objects\": [\n    {\n      \"id\": 1,\n      \"z\": \"a,b:{\\\"}\"\n    }\n  ],\n  \"errors\": [],\n  \"o\": {}\n}";
    assert_eq!(indent_json(input).unwrap(), expected);
}

#[test]
fn invalid_json_is_not_indented() {
    assert!(indent_json("{bad json}").is_none());
}

#[test]
fn result_is_equivalent_json() {
    let input = r#"{"b":[1,2,{"c":null}],"a":true}"#;
    let out = indent_json(input).unwrap();
    let a: serde_json::Value = serde_json::from_str(input).unwrap();
    let b: serde_json::Value = serde_json::from_str(&out).unwrap();
    assert_eq!(a, b);
}
