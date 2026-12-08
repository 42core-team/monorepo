//! A client for writing [CORE](https://coregame.sh) game bots.
//!
//! [`start_game`] connects to the game server and calls a tick callback once
//! per game tick, after the [`Game`] state has been updated. Inside the
//! callback, bots read the state through [`Game`] and queue actions and debug
//! output on the [`Actions`] sink. Both are passed to the callback, so the
//! library needs no global state, apart from a guard that allows only one
//! running game per process.
//!
//! A minimal bot looks like this:
//!
//! ```no_run
//! use core_lib::{start_game, Actions, Game};
//!
//! fn tick(game: &Game, act: &mut Actions) {
//!     if let Err(e) = act.create_unit("Warrior", &["combat"]) {
//!         eprintln!("Queue warrior: {e}");
//!     }
//!     println!("tick {}", game.elapsed_ticks);
//! }
//!
//! fn main() {
//!     if let Err(e) = start_game("My CORE Bot", tick, false) {
//!         println!("Bot error: {e}");
//!         std::process::exit(1);
//!     }
//! }
//! ```
//!
//! [`start_game`] reads the team ID from the first program argument and the
//! server address from the `SERVER_IP` and `SERVER_PORT` environment
//! variables (defaults `127.0.0.1` and `4444`), like the clients in the other
//! languages. Use [`start_game_with`] and [`BotConfig`] to choose them
//! yourself.
//!
//! # Getters
//!
//! [`Game::object_by_id`], [`Game::object_at_pos`], [`Game::objects_filter`],
//! [`Game::nearest_object`] and friends look up objects in the state. The
//! returned objects are views into the current state.
//!
//! # Actions
//!
//! [`Actions::create_unit`], [`Actions::move_unit`], [`Actions::attack`],
//! [`Actions::transfer_gems`] and [`Actions::travel`] are queued locally and
//! sent to the server at the end of the tick. The client only rejects calls
//! that are malformed, such as a unit that is not a unit or a position outside
//! the board. All gameplay rules, including cooldowns, ownership, range and
//! costs, are checked by the server, so an `Ok` result does not mean that an
//! action will succeed. Errors reported by the server are printed to standard
//! output on the next tick, in red.
//!
//! # Debugging
//!
//! [`Actions::add_object_info`] and [`Actions::add_object_path_step`] attach
//! text and paths to objects. They are sent alongside the actions of the
//! current tick and shown in the visualizer. The print helpers
//! [`Game::print_field`], [`Game::print_object`] and friends write a
//! human-readable representation of the state to standard output.
//!
//! # Closing
//!
//! The one thing that may be used from another thread is the [`CloseHandle`]
//! from [`Actions::close_handle`], which ends the game early.
//!
//! # The end of a game
//!
//! The game ends, and [`start_game`] returns `Ok`, once a state update shows
//! no living own core or no living opposing core. If standard input is a
//! terminal, the client then waits up to 30 seconds for ENTER before it
//! prints who won.

#![forbid(unsafe_code)]
#![warn(missing_docs)]

mod actions;
mod bot_config;
mod close;
mod config;
mod connection;
mod debug;
mod error;
mod game;
mod game_loop;
mod indent;
mod object;
mod packet;
mod print;
mod protocol;
mod result;
mod saturate;
mod start;
mod travel;

#[cfg(test)]
mod tests;

pub use actions::Actions;
pub use bot_config::BotConfig;
pub use close::CloseHandle;
pub use config::{
    Component, ComponentPropertyModification, ComponentsConfig, Config, InvalidComponentCondition,
};
pub use error::Error;
pub use game::Game;
pub use object::{
    CoreData, DepositData, Object, ObjectData, ObjectType, Position, UnitData, UnitProperties,
};
pub use start::{start_game, start_game_with};
pub use travel::{TileTravelability, TravelAction, TravelPolicy};
