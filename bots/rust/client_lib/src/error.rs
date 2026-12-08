//! The error type of the client library.

use std::fmt;
use std::io;

/// An error returned by the client library.
///
/// Errors returned by the [`Actions`](crate::Actions) methods only report
/// malformed calls, such as a unit that is not a unit or a position outside
/// the board. Gameplay rules (cooldowns, ownership, range, costs) are checked
/// by the server, so an `Ok` result does not mean that an action will succeed.
#[derive(Debug)]
#[non_exhaustive]
pub enum Error {
    /// No team id was passed as first program argument.
    MissingTeamId,
    /// The first program argument is not a valid team id. Holds a message
    /// that contains the offending value.
    InvalidTeamId(String),
    /// Reading from or writing to the server connection failed.
    Io {
        /// What the library was doing when the error occurred.
        context: &'static str,
        /// The underlying error.
        source: io::Error,
    },
    /// A packet from the server could not be parsed.
    Protocol {
        /// What the library was parsing when the error occurred.
        context: &'static str,
        /// The underlying error.
        source: serde_json::Error,
    },
    /// Object data is missing, does not match the object type, or the server
    /// sent an object of an unknown type.
    InvalidObjectData(String),
    /// An object has a type that does not have the requested data, for
    /// example a wall passed as the unit of an action.
    WrongObjectType(String),
    /// A position lies outside the board.
    InvalidPosition {
        /// The x coordinate of the position.
        x: u32,
        /// The y coordinate of the position.
        y: u32,
    },
    /// A game is already running in this process.
    GameAlreadyRunning,
    /// No game is running, or the connection of the game was closed.
    ClientUnavailable,
}

impl Error {
    pub(crate) fn io(context: &'static str) -> impl FnOnce(io::Error) -> Error {
        move |source| Error::Io { context, source }
    }

    pub(crate) fn protocol(context: &'static str) -> impl FnOnce(serde_json::Error) -> Error {
        move |source| Error::Protocol { context, source }
    }
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Error::MissingTeamId => f.write_str("no team id provided as first program argument"),
            Error::InvalidTeamId(message) => f.write_str(message),
            Error::Io { context, source } => write!(f, "{context}: {source}"),
            Error::Protocol { context, source } => write!(f, "{context}: {source}"),
            Error::InvalidObjectData(message) => write!(f, "invalid object data: {message}"),
            Error::WrongObjectType(message) => write!(f, "wrong object type: {message}"),
            Error::InvalidPosition { x, y } => {
                write!(f, "position ({x}, {y}) is outside the board")
            }
            Error::GameAlreadyRunning => f.write_str("a game is already running"),
            Error::ClientUnavailable => f.write_str("client is not connected or is closed"),
        }
    }
}

impl std::error::Error for Error {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Error::Io { source, .. } => Some(source),
            Error::Protocol { source, .. } => Some(source),
            _ => None,
        }
    }
}
