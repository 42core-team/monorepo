use crate::error::Error;
use std::error::Error as _;
use std::io;

#[test]
fn display_messages() {
    assert_eq!(
        Error::GameAlreadyRunning.to_string(),
        "a game is already running"
    );
    assert_eq!(
        Error::ClientUnavailable.to_string(),
        "client is not connected or is closed"
    );
    assert_eq!(
        Error::InvalidPosition { x: 4, y: 0 }.to_string(),
        "position (4, 0) is outside the board"
    );
    assert_eq!(
        Error::MissingTeamId.to_string(),
        "no team id provided as first program argument"
    );
}

#[test]
fn io_and_protocol_errors_have_a_source() {
    let io_error = Error::Io {
        context: "receive config",
        source: io::Error::new(io::ErrorKind::UnexpectedEof, "gone"),
    };
    assert_eq!(io_error.to_string(), "receive config: gone");
    assert!(io_error.source().is_some());
    let parse = serde_json::from_str::<u32>("x").unwrap_err();
    let protocol = Error::Protocol {
        context: "parse config",
        source: parse,
    };
    assert!(protocol.source().is_some());
    assert!(protocol.to_string().starts_with("parse config: "));
    assert!(Error::ClientUnavailable.source().is_none());
}
