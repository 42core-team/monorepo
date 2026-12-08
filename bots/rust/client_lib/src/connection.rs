//! The line-based TCP connection to the game server.

use crate::error::Error;
use crate::indent::indent_json;
use std::io::{self, BufRead, BufReader, Write};
use std::net::TcpStream;
use std::time::Duration;

/// How long the client waits for a line from the server.
pub(crate) const SOCKET_READ_TIMEOUT: Duration = Duration::from_secs(42);
/// How long the client waits between connection attempts.
const CONNECT_RETRY_DELAY: Duration = Duration::from_millis(350);

/// A connection to the server: newline-delimited JSON in both directions.
pub(crate) struct Connection {
    reader: BufReader<TcpStream>,
    writer: TcpStream,
    debug: bool,
}

impl Connection {
    /// Connects to `addr`, retrying every 350 ms until the server accepts,
    /// like the other official clients: the bot may start before the server
    /// listens. Prints progress to standard output.
    pub fn connect(addr: &str, debug: bool) -> Result<Connection, Error> {
        println!("Connecting to server");
        let stream = loop {
            match TcpStream::connect(addr) {
                Ok(stream) => break stream,
                Err(_) => {
                    print!(".");
                    let _ = io::stdout().flush();
                    std::thread::sleep(CONNECT_RETRY_DELAY);
                }
            }
        };
        println!("Connected!");
        Connection::from_stream(stream, debug)
    }

    /// Wraps an established connection.
    pub fn from_stream(stream: TcpStream, debug: bool) -> Result<Connection, Error> {
        stream
            .set_nodelay(true)
            .map_err(Error::io("configure connection"))?;
        stream
            .set_read_timeout(Some(SOCKET_READ_TIMEOUT))
            .map_err(Error::io("configure connection"))?;
        let writer = stream.try_clone().map_err(Error::io("clone connection"))?;
        Ok(Connection {
            reader: BufReader::new(stream),
            writer,
            debug,
        })
    }

    /// Returns another handle to the socket, used to shut it down.
    pub fn socket_clone(&self) -> Result<TcpStream, Error> {
        self.writer
            .try_clone()
            .map_err(Error::io("clone connection"))
    }

    /// Reads the next line without its trailing newline. A connection that
    /// ends before a newline is an `UnexpectedEof` error.
    pub fn read_line(&mut self, context: &'static str) -> Result<String, Error> {
        let mut line = String::new();
        let n = match self.reader.read_line(&mut line) {
            Ok(n) => n,
            Err(e)
                if matches!(
                    e.kind(),
                    io::ErrorKind::WouldBlock | io::ErrorKind::TimedOut
                ) =>
            {
                let message = format!(
                    "no message from the server for {} seconds",
                    SOCKET_READ_TIMEOUT.as_secs()
                );
                return Err(Error::Io {
                    context,
                    source: io::Error::new(e.kind(), message),
                });
            }
            Err(e) => return Err(Error::io(context)(e)),
        };
        if n == 0 || !line.ends_with('\n') {
            let eof = io::Error::new(io::ErrorKind::UnexpectedEof, "connection closed by server");
            return Err(Error::Io {
                context,
                source: eof,
            });
        }
        line.pop();
        Ok(line)
    }

    /// Writes `data` followed by a newline.
    pub fn send(&mut self, data: &str, context: &'static str) -> Result<(), Error> {
        let mut buffer = Vec::with_capacity(data.len() + 1);
        buffer.extend_from_slice(data.as_bytes());
        buffer.push(b'\n');
        self.writer.write_all(&buffer).map_err(Error::io(context))
    }

    /// Serializes `value` and sends it as one line.
    pub fn send_json<T: serde::Serialize>(
        &mut self,
        value: &T,
        context: &'static str,
    ) -> Result<(), Error> {
        let data = serde_json::to_string(value).map_err(Error::protocol(context))?;
        self.send(&data, context)
    }

    /// Like [`Connection::send_json`], but in debug mode also prints the
    /// serialized actions. Used for the per-tick packets, not for the login.
    pub fn send_actions<T: serde::Serialize>(
        &mut self,
        value: &T,
        context: &'static str,
    ) -> Result<(), Error> {
        let data = serde_json::to_string(value).map_err(Error::protocol(context))?;
        if self.debug {
            println!("Actions: {data}");
        }
        self.send(&data, context)
    }

    /// In debug mode, prints a state line indented, or unchanged if it is not
    /// valid JSON.
    pub fn log_state(&self, line: &str) {
        if self.debug {
            println!(
                "Received state: {}",
                indent_json(line).as_deref().unwrap_or(line)
            );
        }
    }

    /// In debug mode, prints the config line.
    pub fn log_config(&self, line: &str) {
        if self.debug {
            println!("Received config: {line}");
        }
    }
}
