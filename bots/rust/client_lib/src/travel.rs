//! Route planning for [`Actions::travel`](crate::Actions::travel).

use crate::game::Game;
use crate::object::{Object, ObjectType, Position};
use std::cmp::Reverse;
use std::collections::BinaryHeap;

/// How [`Actions::travel`](crate::Actions::travel) treats a tile and its
/// occupant.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum TravelAction {
    /// The tile cannot be entered.
    Block,
    /// The tile can be entered; an occupant blocks this tick but is expected
    /// to move.
    Pass,
    /// The tile can be entered after its occupant has been destroyed.
    Attack,
}

/// The cost of routing a unit through a tile.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct TileTravelability {
    /// The cost added to a route for entering the tile, roughly the number
    /// of ticks it takes. Ignored if `action` is [`TravelAction::Block`].
    pub weight: u32,
    /// What to do with the tile.
    pub action: TravelAction,
}

/// A policy returns the [`TileTravelability`] of the tile at a position for a
/// unit. It is called once for every tile on the board each time a route is
/// planned.
pub type TravelPolicy<'a> = dyn Fn(Position, &Object) -> TileTravelability + 'a;

/// The chosen route of a unit.
#[derive(Debug)]
pub(crate) struct TravelPlan<'a> {
    /// Tiles from the first step to the chosen destination.
    pub path: Vec<Position>,
    /// The object on the first step, if any.
    pub obstacle: Option<&'a Object>,
    /// The action of the policy for the first step.
    pub action: TravelAction,
}

#[derive(Clone, Copy)]
struct Node {
    distance: u64,
    previous: Option<usize>,
    weight: u32,
    action: TravelAction,
    visited: bool,
}

/// Plans the cheapest route of `unit` to `target`. Returns `None` if `unit` is
/// not a unit, a position is off the board, `unit` is already at `target`, or
/// no route makes progress.
pub(crate) fn make_plan<'a>(
    game: &'a Game,
    unit: &Object,
    target: Position,
    policy: Option<&TravelPolicy<'_>>,
) -> Option<TravelPlan<'a>> {
    if !game.is_pos_valid(unit.pos) || !game.is_pos_valid(target) || unit.pos == target {
        return None;
    }
    unit.unit_data().ok()?;
    let default_policy = |pos: Position, unit: &Object| default_tile_travelability(game, pos, unit);
    let policy: &TravelPolicy<'_> = match policy {
        Some(policy) => policy,
        None => &default_policy,
    };

    let size = game.config.grid_size as usize;
    let count = size * size;
    let at = |pos: Position| pos.y as usize * size + pos.x as usize;
    let to_pos = |i: usize| Position::new((i % size) as u32, (i / size) as u32);
    let start = at(unit.pos);
    let destination = at(target);
    let mut nodes: Vec<Node> = (0..count)
        .map(|i| {
            let t = policy(to_pos(i), unit);
            Node {
                distance: u64::MAX,
                previous: None,
                weight: t.weight,
                action: t.action,
                visited: false,
            }
        })
        .collect();

    nodes[start].distance = 0;
    nodes[start].previous = Some(start);
    let mut queue = BinaryHeap::new();
    queue.push(Reverse((0u64, start)));
    while let Some(Reverse((distance, current))) = queue.pop() {
        if nodes[current].visited || distance != nodes[current].distance {
            continue;
        }
        nodes[current].visited = true;
        if current == destination {
            break;
        }
        for next in neighbors(current, size).into_iter().flatten() {
            if nodes[next].action == TravelAction::Block || nodes[next].visited {
                continue;
            }
            let Some(next_distance) = distance.checked_add(u64::from(nodes[next].weight)) else {
                continue;
            };
            if next_distance >= nodes[next].distance {
                continue;
            }
            nodes[next].distance = next_distance;
            nodes[next].previous = Some(current);
            queue.push(Reverse((next_distance, next)));
        }
    }

    let mut chosen = destination;
    if nodes[chosen].distance == u64::MAX {
        chosen = start;
        let mut closest = game.distance(unit.pos, target);
        for (i, node) in nodes.iter().enumerate() {
            if node.distance == u64::MAX {
                continue;
            }
            let distance = game.distance(to_pos(i), target);
            if distance < closest || (distance == closest && node.distance < nodes[chosen].distance)
            {
                chosen = i;
                closest = distance;
            }
        }
    }
    if chosen == start {
        return None;
    }

    let mut path = Vec::new();
    let mut step = chosen;
    while step != start {
        path.push(to_pos(step));
        step = nodes[step].previous?;
    }
    path.reverse();
    let first = path[0];
    Some(TravelPlan {
        obstacle: game.object_at_pos(first),
        action: nodes[at(first)].action,
        path,
    })
}

/// The neighbors of a tile in the order left, right, up, down.
fn neighbors(index: usize, size: usize) -> [Option<usize>; 4] {
    let (x, y) = (index % size, index / size);
    [
        (x > 0).then(|| index - 1),
        (x + 1 < size).then(|| index + 1),
        (y > 0).then(|| index - size),
        (y + 1 < size).then(|| index + size),
    ]
}

/// The default travel policy: the travelability of the tile at `pos` for
/// `unit`, judged by the object on it.
pub(crate) fn default_tile_travelability(
    game: &Game,
    pos: Position,
    unit: &Object,
) -> TileTravelability {
    default_for_object(game.object_at_pos(pos), unit)
}

fn blocked() -> TileTravelability {
    TileTravelability {
        weight: 0,
        action: TravelAction::Block,
    }
}

pub(crate) fn default_for_object(object: Option<&Object>, unit: &Object) -> TileTravelability {
    let Some(object) = object else {
        return TileTravelability {
            weight: 1,
            action: TravelAction::Pass,
        };
    };
    let Ok(unit_data) = unit.unit_data() else {
        return blocked();
    };
    if object.is_friendly(unit_data.team_id) {
        if object.kind == ObjectType::Core {
            return blocked();
        }
        let wait = match object.unit() {
            Some(data) if data.action_cooldown > 0 => {
                u64::from(data.action_cooldown.unsigned_abs())
            }
            _ => 1,
        };
        let weight = u32::try_from(wait + 1).unwrap_or(u32::MAX);
        return TileTravelability {
            weight,
            action: TravelAction::Pass,
        };
    }
    let properties = &unit_data.properties;
    if object.kind == ObjectType::GemPile
        && (properties.max_gems == 0 || unit_data.gems >= properties.max_gems)
    {
        return blocked();
    }

    let mut damage = u64::from(properties.damage_object);
    match object.kind {
        ObjectType::Core => damage = u64::from(properties.damage_core),
        ObjectType::Unit => {
            damage = u64::from(properties.damage_unit);
            if let (true, Some(target)) = (damage > 0, object.unit()) {
                let reduction = target.properties.damage_reduction_percent.clamp(0, 100) as u64;
                damage = ((damage * (100 - reduction) + 50) / 100).max(1);
            }
        }
        ObjectType::GemPile => damage = 1,
        ObjectType::Deposit | ObjectType::Wall => {}
    }
    if damage == 0 {
        return blocked();
    }
    let hp = u64::from(object.hp);
    let attacks = hp.div_ceil(damage);
    let weight = u32::try_from(attacks + 1).unwrap_or(u32::MAX);
    TileTravelability {
        weight,
        action: TravelAction::Attack,
    }
}
