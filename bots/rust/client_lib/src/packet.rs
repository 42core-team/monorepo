//! Packets that the client sends to the server.

use crate::debug::DebugEntry;
use serde::Serialize;

/// The first packet of a game.
#[derive(Debug, Serialize)]
pub(crate) struct Login<'a> {
    pub id: u32,
    pub password: &'a str,
    pub name: &'a str,
}

/// A single bot command, serialized as the server expects it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub(crate) enum Action {
    /// Create a unit; `name: None` lets the server generate a name.
    Create {
        name: Option<String>,
        components: Vec<String>,
    },
    /// Move a unit to a tile.
    Move { unit_id: u32, x: u32, y: u32 },
    /// Attack an object.
    Attack { unit_id: u32, target_id: u32 },
    /// Transfer gems from a unit or core to a tile.
    TransferGems {
        source_id: u32,
        amount: u32,
        x: u32,
        y: u32,
    },
}

/// The packet sent once per tick, even if it is empty.
#[derive(Debug, Serialize)]
pub(crate) struct ClientPacket<'a> {
    pub actions: &'a [Action],
    pub debug_data: &'a [DebugEntry],
}
