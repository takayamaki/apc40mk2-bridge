use tauri::{
    tray::{MouseButtonState, TrayIconBuilder, TrayIconEvent, TrayIconId},
    AppHandle, Manager,
};

const TRAY_ID: &str = "main-tray";
pub const MAIN_WINDOW: &str = "main";

pub fn setup(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let icon = app
        .default_window_icon()
        .cloned()
        .expect("default window icon not set");

    TrayIconBuilder::with_id(TRAY_ID)
        .icon(icon)
        .tooltip(tooltip_text(app))
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main_window(tray.app_handle());
            }
        })
        .build(app)?;

    Ok(())
}

pub fn refresh_tooltip(app: &AppHandle) {
    if let Some(tray) = app.tray_by_id(&TrayIconId::new(TRAY_ID)) {
        let _ = tray.set_tooltip(Some(&tooltip_text(app)));
    }
}

fn tooltip_text(app: &AppHandle) -> String {
    let handle = app.state::<crate::commands::BridgeHandle>();
    let bridge = handle.0.lock();
    format!(
        "APC40mk2 Bridge — {} → {}",
        bridge.input_port_name(),
        bridge.output_port_name()
    )
}

pub fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(MAIN_WINDOW) {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}
