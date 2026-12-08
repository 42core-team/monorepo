//! End-to-end tests against a fake game server on a local TCP socket.

use core_lib::{start_game_with, Actions, BotConfig, Error, Game, ObjectType, Position};
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::{Mutex, MutexGuard};
use std::thread::JoinHandle;
use std::time::Duration;

/// Only one game may run per process, so the tests take turns.
static SERIAL: Mutex<()> = Mutex::new(());

fn serial() -> MutexGuard<'static, ()> {
    SERIAL
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

struct ServerResult {
    login: Value,
    packets: Vec<Value>,
}

/// Accepts one bot, answers the login with a config and every packet with the
/// next of `ticks`. Returns what the bot sent.
fn fake_server(config_line: &str, ticks: Vec<String>) -> (BotConfig, JoinHandle<ServerResult>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let addr = listener.local_addr().unwrap().to_string();
    let config_line = config_line.to_string();
    let handle = std::thread::spawn(move || {
        let (stream, _) = listener.accept().unwrap();
        stream
            .set_read_timeout(Some(Duration::from_secs(10)))
            .unwrap();
        let mut writer: TcpStream = stream.try_clone().unwrap();
        let mut reader = BufReader::new(stream);
        let mut line = String::new();
        reader.read_line(&mut line).unwrap();
        let login: Value = serde_json::from_str(&line).unwrap();
        writeln!(writer, "{config_line}").unwrap();
        let mut packets = Vec::new();
        for tick in ticks {
            line.clear();
            reader.read_line(&mut line).unwrap();
            packets.push(serde_json::from_str(&line).unwrap());
            writeln!(writer, "{tick}").unwrap();
        }
        ServerResult { login, packets }
    });
    let config = BotConfig {
        team_id: 1,
        team_name: "Test".into(),
        server_addr: addr,
        debug: false,
    };
    (config, handle)
}

const CONFIG: &str = r#"{"gridSize":4,"unknownField":1,"components":{"components":[]}}"#;
const TICK1: &str = r#"{"tick":1,"objects":[{"id":1,"type":0,"hp":50,"teamId":1},{"id":2,"type":0,"hp":50,"teamId":2},{"id":7,"type":1,"x":1,"y":1,"hp":5,"teamId":1,"name":"Runner"}],"errors":[]}"#;
const ONLY_OWN_CORE: &str = r#"{"tick":1,"objects":[{"id":1,"type":0,"hp":50,"teamId":1}]}"#;
const TICK2: &str = r#"{"tick":2,"objects":[{"id":2,"hp":0}]}"#;

#[test]
fn plays_a_game_to_the_end_and_sends_a_packet_per_tick() {
    let _turn = serial();
    for run in 0..2 {
        let (config, server) = fake_server(CONFIG, vec![TICK1.into(), TICK2.into()]);
        let mut callbacks = 0u64;
        let result = start_game_with(config.clone(), |game: &Game, act: &mut Actions| {
            callbacks += 1;
            assert_eq!(game.elapsed_ticks, callbacks);
            assert_eq!(game.my_team_id, 1);
            assert_eq!(game.config.grid_size, 4);
            // A nested game is rejected, also from another thread.
            assert!(matches!(
                start_game_with(config.clone(), |_: &Game, _: &mut Actions| {}),
                Err(Error::GameAlreadyRunning)
            ));
            let other = config.clone();
            let concurrent =
                std::thread::spawn(move || start_game_with(other, |_: &Game, _: &mut Actions| {}));
            assert!(matches!(
                concurrent.join().unwrap(),
                Err(Error::GameAlreadyRunning)
            ));

            let unit = game.object_by_id(7).unwrap();
            assert_eq!(unit.kind, ObjectType::Unit);
            assert_eq!(game.object_at_pos(unit.pos).unwrap().id, 7);
            assert_eq!(game.units_by_name_count("Runner"), 1);
            act.move_unit(unit, Position::new(2, 1)).unwrap();
            act.add_object_info(unit, &format!("run {run}\n"));
            act.add_object_path_step(unit, Position::new(2, 1));
        });
        result.unwrap();
        let sent = server.join().unwrap();
        assert_eq!(callbacks, 2);
        assert_eq!(
            sent.login,
            json!({"id": 1, "password": "42", "name": "Test"})
        );
        assert_eq!(sent.packets.len(), 2);
        // The packet after the config is empty but present.
        assert_eq!(sent.packets[0], json!({"actions": [], "debug_data": []}));
        assert_eq!(
            sent.packets[1]["actions"],
            json!([{"type": "move", "unit_id": 7, "x": 2, "y": 1}])
        );
        assert_eq!(
            sent.packets[1]["debug_data"],
            json!([{"object_id": 7, "object_info": format!("run {run}\n"), "object_path": [{"x": 2, "y": 1}]}])
        );
    }
    // The guard was released: a new game can start.
    let (config, server) = fake_server(CONFIG, vec![ONLY_OWN_CORE.into()]);
    start_game_with(config, |_: &Game, _: &mut Actions| {}).unwrap();
    server.join().unwrap();
}

#[test]
fn a_game_without_an_opponent_core_ends_after_the_first_tick() {
    let _turn = serial();
    let (config, server) = fake_server(CONFIG, vec![ONLY_OWN_CORE.into()]);
    start_game_with(config, |_: &Game, _: &mut Actions| {}).unwrap();
    assert_eq!(server.join().unwrap().packets.len(), 1);
}

#[test]
fn malformed_state_returns_a_protocol_error() {
    let _turn = serial();
    let (config, server) = fake_server(CONFIG, vec!["{invalid}".into()]);
    let result = start_game_with(config, |_: &Game, _: &mut Actions| {
        panic!("no callback expected")
    });
    assert!(matches!(result, Err(Error::Protocol { .. })), "{result:?}");
    server.join().unwrap();
    // The guard was released after the failure.
    let (config, server) = fake_server(CONFIG, vec![ONLY_OWN_CORE.into()]);
    start_game_with(config, |_: &Game, _: &mut Actions| {}).unwrap();
    server.join().unwrap();
}

#[test]
fn a_server_that_disconnects_returns_an_io_error() {
    let _turn = serial();
    // The server answers the config's empty packet with a truncated frame.
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let addr = listener.local_addr().unwrap().to_string();
    let server = std::thread::spawn(move || {
        let (stream, _) = listener.accept().unwrap();
        let mut writer = stream.try_clone().unwrap();
        let mut reader = BufReader::new(stream);
        let mut line = String::new();
        reader.read_line(&mut line).unwrap();
        writeln!(writer, "{CONFIG}").unwrap();
        line.clear();
        reader.read_line(&mut line).unwrap();
        write!(writer, r#"{{"tick":1}}"#).unwrap();
    });
    let config = BotConfig {
        team_id: 1,
        team_name: "T".into(),
        server_addr: addr,
        debug: false,
    };
    let result = start_game_with(config, |_: &Game, _: &mut Actions| {});
    assert!(matches!(result, Err(Error::Io { .. })), "{result:?}");
    server.join().unwrap();
}

#[test]
fn close_handle_ends_the_game_from_another_thread() {
    let _turn = serial();
    let tick = r#"{"tick":1,"objects":[{"id":1,"type":0,"hp":50,"teamId":1},{"id":2,"type":0,"hp":50,"teamId":2}]}"#;
    let (config, server) = fake_server(CONFIG, vec![tick.into()]);
    let mut late_handle = None;
    let result = start_game_with(config, |_: &Game, act: &mut Actions| {
        let handle = act.close_handle();
        let closer = handle.clone();
        std::thread::spawn(move || closer.close())
            .join()
            .unwrap()
            .unwrap();
        handle.close().unwrap();
        assert!(matches!(
            act.create_unit("t", &[]),
            Err(Error::ClientUnavailable)
        ));
        late_handle = Some(handle);
    });
    assert!(matches!(result, Err(Error::Io { .. })), "{result:?}");
    server.join().unwrap();
    assert!(matches!(
        late_handle.unwrap().close(),
        Err(Error::ClientUnavailable)
    ));
}

#[test]
fn debug_mode_plays_the_same_game() {
    let _turn = serial();
    let (mut config, server) = fake_server(CONFIG, vec![TICK1.into(), TICK2.into()]);
    config.debug = true;
    start_game_with(config, |_: &Game, _: &mut Actions| {}).unwrap();
    assert_eq!(server.join().unwrap().packets.len(), 2);
}

#[test]
fn a_dead_core_with_negative_hp_ends_the_game_as_won() {
    let _turn = serial();
    let tick2 = r#"{"tick":2,"objects":[{"id":2,"hp":-2}]}"#;
    let (config, server) = fake_server(CONFIG, vec![TICK1.into(), tick2.into()]);
    let mut last_hp = None;
    start_game_with(config, |game: &Game, _: &mut Actions| {
        last_hp = game.object_by_id(2).map(|o| o.hp);
    })
    .unwrap();
    assert_eq!(server.join().unwrap().packets.len(), 2);
    assert_eq!(last_hp, Some(0));
}
