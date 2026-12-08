//! Helpers that find objects in the game state. Not all of them are used by
//! the template bot; they are here for you to build on.

use core_lib::{Game, Object, ObjectType, Position};

/// The own core, nearest to the top left corner of the board.
pub fn own_core(game: &Game) -> Option<&Object> {
    game.nearest_object(Position::default(), is_own_core(game.my_team_id))
}

/// The opponent core, nearest to the top left corner of the board.
pub fn opponent_core(game: &Game) -> Option<&Object> {
    game.nearest_object(Position::default(), is_opponent_core(game.my_team_id))
}

/// The deposit nearest to `pos`.
pub fn nearest_deposit(game: &Game, pos: Position) -> Option<&Object> {
    game.nearest_object(pos, is_deposit)
}

/// The gem pile nearest to `pos`.
pub fn nearest_gem_pile(game: &Game, pos: Position) -> Option<&Object> {
    game.nearest_object(pos, is_gem_pile)
}

/// The deposit or gem pile nearest to `pos`.
pub fn nearest_deposit_or_gem_pile(game: &Game, pos: Position) -> Option<&Object> {
    game.nearest_object(pos, is_deposit_or_gem_pile)
}

/// All units of the own team.
pub fn own_units(game: &Game) -> Vec<&Object> {
    game.objects_filter(is_own_unit(game.my_team_id))
}

/// All units of other teams.
pub fn opponent_units(game: &Game) -> Vec<&Object> {
    game.objects_filter(is_opponent_unit(game.my_team_id))
}

/// The opponent unit nearest to `pos`.
pub fn nearest_opponent_unit(game: &Game, pos: Position) -> Option<&Object> {
    game.nearest_object(pos, is_opponent_unit(game.my_team_id))
}

pub fn is_deposit(obj: &Object) -> bool {
    obj.kind == ObjectType::Deposit
}

pub fn is_gem_pile(obj: &Object) -> bool {
    obj.kind == ObjectType::GemPile
}

pub fn is_deposit_or_gem_pile(obj: &Object) -> bool {
    is_deposit(obj) || is_gem_pile(obj)
}

pub fn is_own_core(my_team_id: u32) -> impl Fn(&Object) -> bool {
    move |obj| obj.core().is_some_and(|data| data.team_id == my_team_id)
}

pub fn is_opponent_core(my_team_id: u32) -> impl Fn(&Object) -> bool {
    move |obj| obj.core().is_some_and(|data| data.team_id != my_team_id)
}

pub fn is_own_unit(my_team_id: u32) -> impl Fn(&Object) -> bool {
    move |obj| obj.unit().is_some_and(|data| data.team_id == my_team_id)
}

pub fn is_opponent_unit(my_team_id: u32) -> impl Fn(&Object) -> bool {
    move |obj| obj.unit().is_some_and(|data| data.team_id != my_team_id)
}
