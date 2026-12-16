use parking_lot::Mutex;
use tauri::{AppHandle, Emitter, State};

use crate::midi::{self, bridge::Bridge, sysex::ApcMode};

pub struct BridgeHandle(pub Mutex<Bridge>);

#[derive(serde::Serialize)]
pub struct BridgeInfo {
    state: String,
    input_port: String,
    output_port: String,
    input_ports: Vec<String>,
    output_ports: Vec<String>,
}

#[tauri::command]
pub fn get_bridge_info(state: State<'_, BridgeHandle>) -> BridgeInfo {
    let bridge = state.0.lock();
    BridgeInfo {
        state: format!("{:?}", bridge.state()),
        input_port: bridge.input_port_name(),
        output_port: bridge.output_port_name(),
        input_ports: midi::list_input_ports(),
        output_ports: midi::list_output_ports(),
    }
}

#[tauri::command]
pub fn set_input_port(name: String, app: AppHandle, state: State<'_, BridgeHandle>) {
    state.0.lock().set_input_port(name);
    crate::tray::refresh_tooltip(&app);
}

#[tauri::command]
pub fn set_output_port(name: String, app: AppHandle, state: State<'_, BridgeHandle>) {
    state.0.lock().set_output_port(name);
    crate::tray::refresh_tooltip(&app);
}

#[tauri::command]
pub fn start_bridge(state: State<'_, BridgeHandle>) -> Result<(), String> {
    state.0.lock().start()
}

#[tauri::command]
pub fn stop_bridge(state: State<'_, BridgeHandle>) {
    state.0.lock().stop();
}

#[tauri::command]
pub fn send_mode(mode: u8, state: State<'_, BridgeHandle>) -> Result<(), String> {
    let mode = match mode {
        0 => ApcMode::Generic,
        1 => ApcMode::Ableton,
        2 => ApcMode::AlternateAbleton,
        other => return Err(format!("Unknown mode: {}", other)),
    };
    state.0.lock().send_sysex(&mode.sysex_message())
}

/// Runs the midiStreamOut experiment on the current output port in the
/// background; progress arrives as `stream-test-log` events.
#[tauri::command]
pub fn run_stream_test(app: AppHandle, state: State<'_, BridgeHandle>) {
    let output_name = state.0.lock().output_port_name();
    std::thread::spawn(move || {
        let _ = app.emit(
            "stream-test-log",
            vec!["Starting midiStreamOut test...".to_string()],
        );
        let log = match midi::stream_test::run(&output_name) {
            Ok(log) => log,
            Err(e) => vec![format!("ERROR: {}", e)],
        };
        let _ = app.emit("stream-test-log", log);
    });
}

#[tauri::command]
pub fn quit_app(app: AppHandle, state: State<'_, BridgeHandle>) {
    state.0.lock().stop();
    app.exit(0);
}
