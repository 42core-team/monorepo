//! The action sink that bots use to queue actions and debug output.

use crate::close::{CloseHandle, Shared};
use crate::debug::{DebugData, DebugEntry};
use crate::error::Error;
use crate::game::Game;
use crate::object::{Object, ObjectType, Position};
use crate::packet::Action;
use crate::travel::{make_plan, TravelAction, TravelPolicy};
use std::sync::Arc;

/// Collects the actions and debug output of one tick.
///
/// The tick callback receives an `Actions` next to the read-only
/// [`Game`]. Everything queued during the callback is sent to the server when
/// the callback returns. The methods only reject calls that are malformed,
/// such as a unit that is not a unit or a position outside the board. All
/// gameplay rules, including cooldowns, ownership, range and costs, are
/// checked by the server, so an `Ok` result does not mean that an action will
/// succeed. Errors reported by the server are printed to standard output on
/// the next tick.
#[derive(Debug)]
pub struct Actions {
    queue: Vec<Action>,
    debug: DebugData,
    grid_size: u32,
    shared: Arc<Shared>,
}

impl Actions {
    pub(crate) fn new(shared: Arc<Shared>) -> Self {
        Actions {
            queue: Vec::new(),
            debug: DebugData::default(),
            grid_size: 0,
            shared,
        }
    }

    pub(crate) fn set_grid_size(&mut self, grid_size: u32) {
        self.grid_size = grid_size;
    }

    /// Empties the queues and returns the actions and debug entries to send.
    pub(crate) fn take_packet(&mut self) -> (Vec<Action>, Vec<DebugEntry>) {
        (std::mem::take(&mut self.queue), self.debug.take())
    }

    /// Returns a handle that closes the connection of the game from another
    /// thread.
    pub fn close_handle(&self) -> CloseHandle {
        CloseHandle::new(Arc::clone(&self.shared))
    }

    fn check_client(&self) -> Result<(), Error> {
        if self.shared.is_closed() {
            return Err(Error::ClientUnavailable);
        }
        Ok(())
    }

    fn check_position(&self, pos: Position) -> Result<(), Error> {
        if pos.x >= self.grid_size || pos.y >= self.grid_size {
            return Err(Error::InvalidPosition { x: pos.x, y: pos.y });
        }
        Ok(())
    }

    fn check_unit(unit: &Object) -> Result<(), Error> {
        if unit.kind != ObjectType::Unit {
            return Err(Error::WrongObjectType(format!(
                "object {} is not a unit",
                unit.id
            )));
        }
        Ok(())
    }

    /// Queues the creation of a unit with the given `name`, built from the
    /// components with the given IDs. If `name` is empty, the server generates
    /// a name.
    ///
    /// Returns an error only if the game is closed. Costs, cooldowns and
    /// component rules are checked by the server.
    pub fn create_unit(&mut self, name: &str, components: &[&str]) -> Result<(), Error> {
        self.check_client()?;
        self.queue.push(Action::Create {
            name: (!name.is_empty()).then(|| name.to_string()),
            components: components.iter().map(|c| c.to_string()).collect(),
        });
        Ok(())
    }

    /// Queues a move of `unit` to `pos`.
    ///
    /// Returns an error if the game is closed, `unit` is not a unit or `pos`
    /// is not on the board. Cooldown, ownership, occupancy and range are
    /// checked by the server.
    pub fn move_unit(&mut self, unit: &Object, pos: Position) -> Result<(), Error> {
        self.check_client()?;
        Self::check_unit(unit)?;
        self.check_position(pos)?;
        self.queue.push(Action::Move {
            unit_id: unit.id,
            x: pos.x,
            y: pos.y,
        });
        Ok(())
    }

    /// Queues an attack of `attacker` on `target`.
    ///
    /// Returns an error if the game is closed or `attacker` is not a unit.
    /// Cooldown, ownership and range are checked by the server.
    pub fn attack(&mut self, attacker: &Object, target: &Object) -> Result<(), Error> {
        self.check_client()?;
        Self::check_unit(attacker)?;
        self.queue.push(Action::Attack {
            unit_id: attacker.id,
            target_id: target.id,
        });
        Ok(())
    }

    /// Queues a transfer of `amount` gems from `source`, which must be a unit
    /// or a core, to the tile at `target_pos`.
    ///
    /// Returns an error if the game is closed, `source` is neither a unit nor
    /// a core, or `target_pos` is not on the board. Available gems, cooldown,
    /// ownership and range are checked by the server.
    pub fn transfer_gems(
        &mut self,
        source: &Object,
        target_pos: Position,
        amount: u32,
    ) -> Result<(), Error> {
        self.check_client()?;
        if source.kind != ObjectType::Unit && source.kind != ObjectType::Core {
            return Err(Error::WrongObjectType(format!(
                "transfer gems source {} must be a unit or core",
                source.id
            )));
        }
        self.check_position(target_pos)?;
        self.queue.push(Action::TransferGems {
            source_id: source.id,
            amount,
            x: target_pos.x,
            y: target_pos.y,
        });
        Ok(())
    }

    /// Queues the next step of `unit` along the cheapest route to `target`,
    /// as determined by `policy`. The step is a [`move_unit`](Self::move_unit)
    /// onto the next tile or, if that tile is occupied by an object that the
    /// policy marks as [`TravelAction::Attack`], an
    /// [`attack`](Self::attack) on that object. An occupant marked as
    /// [`TravelAction::Pass`] makes `travel` wait instead. The chosen route is
    /// added to the unit's debug path with
    /// [`add_object_path_step`](Self::add_object_path_step).
    ///
    /// If `target` cannot be reached, `travel` heads for the reachable tile
    /// closest to `target`. If `unit` is already at `target` or cannot make
    /// progress, nothing is queued and `Ok` is returned.
    ///
    /// `None` selects the default policy:
    /// - empty tiles cost 1;
    /// - friendly units can be passed and cost more the longer their
    ///   cooldown;
    /// - friendly cores block;
    /// - gem piles block if the unit cannot carry more gems;
    /// - other objects that the unit cannot damage block;
    /// - other objects that the unit can damage are marked for attack and cost
    ///   the number of attacks needed to destroy them, plus one.
    ///
    /// Returns an error if the game is closed, `unit` is not a unit, or the
    /// position of `unit` or `target` is not on the board. As with the other
    /// actions, gameplay rules are checked by the server.
    pub fn travel(
        &mut self,
        game: &Game,
        unit: &Object,
        target: Position,
        policy: Option<&TravelPolicy<'_>>,
    ) -> Result<(), Error> {
        self.check_client()?;
        unit.unit_data()?;
        self.check_position(unit.pos)?;
        self.check_position(target)?;
        let Some(plan) = make_plan(game, unit, target, policy) else {
            return Ok(());
        };
        for step in &plan.path {
            self.add_object_path_step(unit, *step);
        }
        match plan.obstacle {
            Some(obstacle) if plan.action == TravelAction::Attack => self.attack(unit, obstacle),
            Some(_) => Ok(()),
            None => self.move_unit(unit, plan.path[0]),
        }
    }

    /// Appends `text` to the debug text of `obj` for the current tick. The
    /// text is shown in the visualizer. Repeated calls for the same object
    /// concatenate their text, so end each entry with a newline.
    ///
    /// Does nothing if the game is closed.
    pub fn add_object_info(&mut self, obj: &Object, text: &str) {
        if self.check_client().is_ok() {
            self.debug.add_info(obj.id, text);
        }
    }

    /// Appends `pos` to the debug path of `unit` for the current tick. The
    /// path is drawn in the visualizer. [`travel`](Self::travel) adds its
    /// chosen route automatically.
    ///
    /// Does nothing if the game is closed.
    pub fn add_object_path_step(&mut self, unit: &Object, pos: Position) {
        if self.check_client().is_ok() {
            self.debug.add_path_step(unit.id, pos);
        }
    }
}
