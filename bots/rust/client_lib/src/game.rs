//! The game state and the getters that search it.

use crate::config::Config;
use crate::object::{Object, ObjectType, Position};

/// The state of a running game as seen by one team.
///
/// The library updates the state before each call of the tick callback; bots
/// only read it. Methods that search `objects` run in time linear in the
/// number of objects, except [`Game::object_at_pos`], which uses a position
/// index that the library rebuilds after each update. If you build or modify
/// a `Game` yourself, for example in tests, call [`Game::reindex`] afterwards.
#[derive(Clone, Debug, Default)]
pub struct Game {
    /// Configuration received when the game started.
    pub config: Config,
    /// Objects currently on the board, in server order. New objects are
    /// appended and dead objects are removed.
    pub objects: Vec<Object>,
    /// Number of ticks since the game started.
    pub elapsed_ticks: u64,
    /// Team ID of this bot.
    pub my_team_id: u32,
    /// Maps each tile, at `y * grid_size + x`, to the index of the first
    /// object on it. Only valid for the `objects` it was built from.
    index: Vec<Option<usize>>,
    indexed_objects: usize,
}

impl Game {
    /// Creates a game without objects for team `my_team_id`.
    pub fn new(config: Config, my_team_id: u32) -> Self {
        Game {
            config,
            my_team_id,
            ..Game::default()
        }
    }

    /// Rebuilds the position index from `objects`. The library calls this
    /// after each state update; call it yourself after changing `objects` or
    /// object positions by hand.
    pub fn reindex(&mut self) {
        let size = self.config.grid_size as usize;
        self.index.clear();
        self.index.resize(size * size, None);
        for (i, obj) in self.objects.iter().enumerate() {
            if !self.is_pos_valid(obj.pos) {
                continue;
            }
            let tile = obj.pos.y as usize * size + obj.pos.x as usize;
            if self.index[tile].is_none() {
                self.index[tile] = Some(i);
            }
        }
        self.indexed_objects = self.objects.len();
    }

    /// Returns the object with the given id.
    pub fn object_by_id(&self, id: u32) -> Option<&Object> {
        self.objects.iter().find(|o| o.id == id)
    }

    /// Returns the object at `pos`, or `None` if the tile is empty or `pos`
    /// is not on the board. If several objects share a tile, it returns the
    /// one that appears first in `objects`.
    pub fn object_at_pos(&self, pos: Position) -> Option<&Object> {
        if !self.is_pos_valid(pos) {
            return None;
        }
        let size = self.config.grid_size as usize;
        if self.indexed_objects == self.objects.len() && self.index.len() == size * size {
            let i = self.index[pos.y as usize * size + pos.x as usize]?;
            if let Some(obj) = self.objects.get(i).filter(|o| o.pos == pos) {
                return Some(obj);
            }
        }
        self.objects.iter().find(|o| o.pos == pos)
    }

    /// Returns all objects for which `predicate` returns true, in the order
    /// of `objects`.
    pub fn objects_filter(&self, mut predicate: impl FnMut(&Object) -> bool) -> Vec<&Object> {
        self.objects.iter().filter(|o| predicate(o)).collect()
    }

    /// Returns the number of objects for which `predicate` returns true.
    /// `None` matches every object.
    pub fn objects_filter_count(&self, predicate: Option<&dyn Fn(&Object) -> bool>) -> usize {
        match predicate {
            Some(predicate) => self.objects.iter().filter(|o| predicate(o)).count(),
            None => self.objects.len(),
        }
    }

    /// Returns the units of team `my_team_id` whose name is `name`. An empty
    /// name matches nothing.
    pub fn units_by_name(&self, name: &str) -> Vec<&Object> {
        if name.is_empty() {
            return Vec::new();
        }
        self.objects_filter(|o| self.is_own_unit_named(o, name))
    }

    /// Returns the number of units of team `my_team_id` whose name is `name`.
    /// An empty name matches nothing.
    pub fn units_by_name_count(&self, name: &str) -> usize {
        if name.is_empty() {
            return 0;
        }
        self.objects
            .iter()
            .filter(|o| self.is_own_unit_named(o, name))
            .count()
    }

    fn is_own_unit_named(&self, obj: &Object, name: &str) -> bool {
        obj.kind == ObjectType::Unit
            && obj
                .unit()
                .is_some_and(|d| d.team_id == self.my_team_id && d.name == name)
    }

    /// Returns the object closest to `from` for which `predicate` returns
    /// true, measured by [`Game::distance`]. Ties are broken in favor of the
    /// object that appears first in `objects`.
    pub fn nearest_object(
        &self,
        from: Position,
        mut predicate: impl FnMut(&Object) -> bool,
    ) -> Option<&Object> {
        let mut nearest: Option<(&Object, u64)> = None;
        for obj in self.objects.iter().filter(|o| predicate(o)) {
            let dist = self.distance(from, obj.pos);
            if nearest.is_none_or(|(_, best)| dist < best) {
                nearest = Some((obj, dist));
            }
        }
        nearest.map(|(obj, _)| obj)
    }

    /// Reports whether `pos` lies on the board.
    pub fn is_pos_valid(&self, pos: Position) -> bool {
        pos.x < self.config.grid_size && pos.y < self.config.grid_size
    }

    /// Returns the Manhattan distance between `a` and `b`, which is the
    /// minimum number of moves between them on an empty board.
    pub fn distance(&self, a: Position, b: Position) -> u64 {
        u64::from(a.x.abs_diff(b.x)) + u64::from(a.y.abs_diff(b.y))
    }
}
