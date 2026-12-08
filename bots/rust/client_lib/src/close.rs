//! Shared connection state and the handle that closes a running game.

use crate::error::Error;
use std::io;
use std::net::{Shutdown, TcpStream};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};

/// State shared by the game loop, the [`Actions`](crate::Actions) and the
/// [`CloseHandle`]s of one game.
#[derive(Debug)]
pub(crate) struct Shared {
    closed: AtomicBool,
    /// A clone of the socket that is used to shut the connection down. It is
    /// `None` once the game has ended.
    socket: Mutex<Option<TcpStream>>,
}

impl Shared {
    pub fn new(socket: Option<TcpStream>) -> Arc<Shared> {
        Arc::new(Shared {
            closed: AtomicBool::new(false),
            socket: Mutex::new(socket),
        })
    }

    fn socket(&self) -> MutexGuard<'_, Option<TcpStream>> {
        self.socket
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// Reports whether the connection was closed or the game has ended.
    pub fn is_closed(&self) -> bool {
        self.closed.load(Ordering::SeqCst)
    }

    /// Marks the game as ended and shuts the socket down.
    pub fn finish(&self) {
        self.closed.store(true, Ordering::SeqCst);
        if let Some(socket) = self.socket().take() {
            let _ = socket.shutdown(Shutdown::Both);
        }
    }
}

/// A handle that closes the connection of the running game from any thread.
///
/// Get one with [`Actions::close_handle`](crate::Actions::close_handle) inside
/// the tick callback and move it to another thread. Closing makes
/// [`start_game`](crate::start_game) return an I/O error, and makes the
/// actions of the closed game return [`Error::ClientUnavailable`]. The handle
/// is cheap to clone.
#[derive(Clone, Debug)]
pub struct CloseHandle {
    shared: Arc<Shared>,
}

impl CloseHandle {
    pub(crate) fn new(shared: Arc<Shared>) -> Self {
        CloseHandle { shared }
    }

    /// Closes the connection of the game. Calling it again while the game
    /// loop is still unwinding has no effect and returns `Ok`. It returns
    /// [`Error::ClientUnavailable`] once the game has ended.
    pub fn close(&self) -> Result<(), Error> {
        let socket = self.shared.socket();
        let Some(socket) = socket.as_ref() else {
            return Err(Error::ClientUnavailable);
        };
        if self.shared.closed.swap(true, Ordering::SeqCst) {
            return Ok(());
        }
        match socket.shutdown(Shutdown::Both) {
            Err(e) if e.kind() != io::ErrorKind::NotConnected => Err(Error::Io {
                context: "close connection",
                source: e,
            }),
            _ => Ok(()),
        }
    }
}
