mod commands;
mod http;
mod keyring;
mod state;
mod updater;

use tauri::Manager;

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let data = app.path().app_data_dir()?;
            app.manage(state::AppState::load(data)?);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::bootstrap,
            commands::save_settings,
            commands::set_api_key,
            commands::delete_api_key,
            commands::test_connection,
            commands::preview_input,
            commands::translate,
            commands::cancel,
            commands::refine,
            commands::back_translate,
            commands::alternatives,
            commands::smooth,
            commands::glossary_save,
            commands::glossary_delete,
            commands::glossary_toggle,
            commands::history_update,
            commands::history_delete,
            commands::history_clear,
            updater::check_update,
            updater::install_update,
        ])
        .run(tauri::generate_context!())
        .expect("failed to start");
}
