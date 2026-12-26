//! Writes developer-contributed data (dead artwork URLs, validated local-library CDN URLs)
//! discovered by this app's local-scan pipeline into this app's own data directory, for
//! scripts/import-contributions.sh to merge into the repo's appid-sharded `data/contributions/`
//! before a release bake folds them in - see docs/plans/release-pipeline-plan.md, Step 2.4. Deliberately dumb: the actual
//! `AppDetailsData` shape and merge semantics live client-side (TypeScript already owns that
//! type); this module only ever writes bytes it's given to one of two known files.

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use tauri::Manager;

const CONTRIBUTIONS_SUBDIR: &str = "contributions";
const DEAD_PATHS_FILENAME: &str = "artwork-dead-paths.ndjson";
const LIBRARY_ART_URLS_FILENAME: &str = "library-art-urls.ndjson";

fn contributions_dir(app_handle: &tauri::AppHandle) -> Result<PathBuf, String> {
    let app_data_dir = app_handle
        .path()
        .app_data_dir()
        .map_err(|e| format!("failed to resolve app data dir: {e}"))?;
    Ok(app_data_dir.join(CONTRIBUTIONS_SUBDIR))
}

fn write_file(dir: &Path, filename: &str, contents: &str) -> Result<PathBuf, String> {
    fs::create_dir_all(dir).map_err(|e| format!("failed to create {}: {e}", dir.display()))?;
    let path = dir.join(filename);
    fs::write(&path, contents).map_err(|e| format!("failed to write {}: {e}", path.display()))?;
    Ok(path)
}

fn append_line(dir: &Path, filename: &str, line: &str) -> Result<PathBuf, String> {
    fs::create_dir_all(dir).map_err(|e| format!("failed to create {}: {e}", dir.display()))?;
    let path = dir.join(filename);
    let mut file = fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&path)
        .map_err(|e| format!("failed to open {}: {e}", path.display()))?;
    writeln!(file, "{line}").map_err(|e| format!("failed to append to {}: {e}", path.display()))?;
    Ok(path)
}

/// Snapshot export, not a live-written log - the caller reads `AppDetailsCache`'s current
/// `artwork_dead_paths` across every appid and rebuilds the whole file each time, so this
/// overwrites rather than appends. `contents` is already-formatted NDJSON (one JSON object per
/// line); this command never inspects or validates its shape.
#[tauri::command]
pub fn write_artwork_dead_paths_snapshot(
    app_handle: tauri::AppHandle,
    contents: String,
) -> Result<String, String> {
    let dir = contributions_dir(&app_handle)?;
    let path = write_file(&dir, DEAD_PATHS_FILENAME, &contents)?;
    Ok(path.display().to_string())
}

/// Appends one already-validated line, creating the file if absent - called once per successful
/// library-URL validation as it completes, not batched, so progress survives an interrupted run.
#[tauri::command]
pub fn append_library_art_url_contribution(
    app_handle: tauri::AppHandle,
    line: String,
) -> Result<String, String> {
    let dir = contributions_dir(&app_handle)?;
    let path = append_line(&dir, LIBRARY_ART_URLS_FILENAME, &line)?;
    Ok(path.display().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    #[test]
    fn writes_and_overwrites_snapshot_file() {
        let dir = TempDir::new().unwrap();
        write_file(dir.path(), DEAD_PATHS_FILENAME, "line one\n").unwrap();
        write_file(dir.path(), DEAD_PATHS_FILENAME, "line two\n").unwrap();
        let contents = fs::read_to_string(dir.path().join(DEAD_PATHS_FILENAME)).unwrap();
        assert_eq!(contents, "line two\n");
    }

    #[test]
    fn creates_missing_contributions_directory() {
        let dir = TempDir::new().unwrap();
        let nested = dir.path().join(CONTRIBUTIONS_SUBDIR);
        write_file(&nested, DEAD_PATHS_FILENAME, "content").unwrap();
        assert!(nested.join(DEAD_PATHS_FILENAME).is_file());
    }

    #[test]
    fn appends_multiple_lines_in_order() {
        let dir = TempDir::new().unwrap();
        append_line(dir.path(), LIBRARY_ART_URLS_FILENAME, "{\"appid\":1}").unwrap();
        append_line(dir.path(), LIBRARY_ART_URLS_FILENAME, "{\"appid\":2}").unwrap();
        let contents = fs::read_to_string(dir.path().join(LIBRARY_ART_URLS_FILENAME)).unwrap();
        assert_eq!(contents, "{\"appid\":1}\n{\"appid\":2}\n");
    }

    #[test]
    fn append_creates_missing_contributions_directory() {
        let dir = TempDir::new().unwrap();
        let nested = dir.path().join(CONTRIBUTIONS_SUBDIR);
        append_line(&nested, LIBRARY_ART_URLS_FILENAME, "{\"appid\":1}").unwrap();
        assert!(nested.join(LIBRARY_ART_URLS_FILENAME).is_file());
    }
}
