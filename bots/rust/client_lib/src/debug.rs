//! Debug text and paths that are shown in the visualizer.

use crate::object::Position;
use serde::Serialize;

/// The debug text and path attached to one object during one tick.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize)]
pub(crate) struct DebugEntry {
    pub object_id: u32,
    pub object_info: String,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub object_path: Vec<Position>,
}

/// The debug entries created during one tick, with at most one entry per
/// object, in order of first use.
#[derive(Clone, Debug, Default)]
pub(crate) struct DebugData {
    entries: Vec<DebugEntry>,
}

impl DebugData {
    fn entry(&mut self, object_id: u32) -> &mut DebugEntry {
        if let Some(i) = self.entries.iter().position(|e| e.object_id == object_id) {
            return &mut self.entries[i];
        }
        self.entries.push(DebugEntry {
            object_id,
            ..DebugEntry::default()
        });
        self.entries.last_mut().expect("entry was just pushed")
    }

    /// Appends `info` to the debug text of the object.
    pub fn add_info(&mut self, object_id: u32, info: &str) {
        self.entry(object_id).object_info.push_str(info);
    }

    /// Appends `pos` to the debug path of the object.
    pub fn add_path_step(&mut self, object_id: u32, pos: Position) {
        self.entry(object_id).object_path.push(pos);
    }

    /// Returns the collected entries and empties the collection.
    pub fn take(&mut self) -> Vec<DebugEntry> {
        std::mem::take(&mut self.entries)
    }
}
