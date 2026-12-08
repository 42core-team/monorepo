use super::support::{core, game};
use crate::result::{has_living_opponent_core, is_game_over, own_core, result_message};

#[test]
fn own_core_lookup_picks_the_nearest_valid_own_core() {
    let mut g = game(
        8,
        vec![
            core(9, 5, 0, 2, 1),
            core(1, 5, 5, 1, 1),
            core(2, 1, 0, 1, 1),
        ],
    );
    g.my_team_id = 1;
    assert_eq!(own_core(&g).unwrap().id, 2);
    g.objects.clear();
    assert!(own_core(&g).is_none());
}

#[test]
fn game_over_conditions() {
    let mut g = game(8, vec![core(1, 0, 0, 1, 50), core(2, 7, 7, 2, 50)]);
    assert!(!is_game_over(&g));
    g.objects[1].hp = 0;
    assert!(is_game_over(&g));
    assert!(!has_living_opponent_core(&g));
    assert_eq!(result_message(&g), "Game over! You won!");

    g.objects[0].hp = 0;
    assert_eq!(result_message(&g), "Game over! You lost!");
    g.objects[1].hp = 5;
    assert!(is_game_over(&g));

    // No own core at all: over, lost.
    g.objects.remove(0);
    assert!(is_game_over(&g));
    assert_eq!(result_message(&g), "Game over! You lost!");
}
