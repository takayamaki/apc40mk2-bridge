mod commands;
mod midi;
mod tray;

use commands::BridgeHandle;
use midi::bridge::Bridge;
use parking_lot::Mutex;
use tauri::{Manager, RunEvent, WindowEvent};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let bridge = Bridge::new(app.handle().clone());
            app.manage(BridgeHandle(Mutex::new(bridge)));
            tray::setup(app.handle())?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_bridge_info,
            commands::set_input_port,
            commands::set_output_port,
            commands::start_bridge,
            commands::stop_bridge,
            commands::send_mode,
            commands::run_stream_test,
            commands::quit_app,
        ])
        .build(tauri::generate_context!())
        .expect("error while building application")
        .run(|app, event| {
            let RunEvent::WindowEvent { label, event, .. } = &event else {
                return;
            };
            let Some(window) = app.get_webview_window(label) else {
                return;
            };
            match event {
                // Closing or minimizing puts the app back into the tray.
                WindowEvent::CloseRequested { api, .. } => {
                    api.prevent_close();
                    let _ = window.hide();
                }
                WindowEvent::Resized(_) if window.is_minimized().unwrap_or(false) => {
                    let _ = window.hide();
                }
                _ => {}
            }
        });
}
