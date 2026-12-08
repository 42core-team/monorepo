//! Helpers shared by the unit tests.

use crate::actions::Actions;
use crate::close::Shared;
use crate::config::Config;
use crate::game::Game;
use crate::object::{
    CoreData, DepositData, Object, ObjectData, ObjectType, Position, UnitData, UnitProperties,
};

/// A unit of `team` at `(x, y)` with 10 hit points.
pub fn unit(id: u32, x: u32, y: u32, team: u32, properties: UnitProperties) -> Object {
    Object {
        id,
        kind: ObjectType::Unit,
        pos: Position::new(x, y),
        hp: 10,
        team_id: team,
        data: ObjectData::Unit(UnitData {
            team_id: team,
            properties,
            ..UnitData::default()
        }),
    }
}

/// A core of `team` at `(x, y)`.
pub fn core(id: u32, x: u32, y: u32, team: u32, hp: u32) -> Object {
    Object {
        id,
        kind: ObjectType::Core,
        pos: Position::new(x, y),
        hp,
        team_id: team,
        data: ObjectData::Core(CoreData {
            team_id: team,
            ..CoreData::default()
        }),
    }
}

/// A wall with `hp` hit points.
pub fn wall(id: u32, x: u32, y: u32, hp: u32) -> Object {
    Object {
        hp,
        ..Object::new(id, ObjectType::Wall, Position::new(x, y))
    }
}

/// A gem pile holding `gems`.
pub fn gem_pile(id: u32, x: u32, y: u32, hp: u32, gems: u32) -> Object {
    Object {
        hp,
        data: ObjectData::Deposit(DepositData { gems }),
        ..Object::new(id, ObjectType::GemPile, Position::new(x, y))
    }
}

/// A game on a square board with the given objects, already indexed.
pub fn game(grid_size: u32, objects: Vec<Object>) -> Game {
    let config = Config {
        grid_size,
        ..Config::default()
    };
    let mut game = Game::new(config, 1);
    game.objects = objects;
    game.reindex();
    game
}

/// An `Actions` that is not connected to a server, for a board of `grid_size`.
pub fn actions(grid_size: u32) -> Actions {
    let mut actions = Actions::new(Shared::new(None));
    actions.set_grid_size(grid_size);
    actions
}

/// Serializes the queued actions as JSON values.
pub fn queued(actions: &mut Actions) -> Vec<serde_json::Value> {
    let (queued, _) = actions.take_packet();
    queued
        .iter()
        .map(|a| serde_json::to_value(a).unwrap())
        .collect()
}
