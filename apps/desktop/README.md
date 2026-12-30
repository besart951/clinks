# CLinks desktop

The Tauri 2 shell bundles the static web workspace. Install the Tauri platform prerequisites and Rust, then run `pnpm --filter @clinks/desktop desktop:build --debug --no-bundle` from the repository root to build a local executable. The default bundle opens the standalone demo.

## Local launch and regression check

Tauri builds the desktop assets in `apps/web/.svelte-kit/desktop` and opens `/index.html`. Keep the leading slash. Tauri strips a bare `index.html` from the internal URL. On Linux, WebKitGTK can then report different paths for the window and the parsed URL, making the hash router reload the same page. The package keeps the hashed script policy and split bundles. It skips service worker registration and deployment polling.

1. Build without `VITE_API_URL`. Start the executable with networking disabled and the demo's simulated offline switch off. The login page must stay visible without reloading.
2. Choose a demo account, open the populated dashboard, then navigate to Contacts and Calendar. Reopen the app with the same profile and check the session and calendar again.
3. In Media, load the example playlists and play two different exercises. On Linux, WebKitGTK needs a temporary object URL to play a bundled `tauri:` video. The [demo video adapter](../web/src/lib/platform/demo-video.ts) releases it when the player closes or the selection changes.
4. Run `pnpm verify` for the build settings and network tests. Run `pnpm --filter @clinks/web test:artifact` for the separate HTML file. The test copies just that file and checks offline sign-in and reload at phone and desktop widths.

The Linux check used a debug executable with WebKitGTK. Repeat the check on Windows and macOS before distributing there.

## Connected release

For a connected release, supply a Tauri config override using `--config` and set `app.windows[0].url` to the deployed HTTPS workspace under the same site as the API. This preserves the browser refresh cookie's same-site boundary. The window has no privileged native capabilities. Verify persistent storage and offline behaviour on each target webview. The native PowerSync Tauri plugin, platform signing and distribution remain separate release steps.
