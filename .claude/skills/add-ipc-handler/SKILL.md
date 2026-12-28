---
name: add-ipc-handler
description: Steps for adding a new IPC channel/handler to the AGS ERP Electron app (a new window.api.invoke() call). Use when adding or wiring up a new ipcMain.handle() in ipcHandlers.js, allowlisting it in preload.js, or adding a main-to-renderer push event.
---

# Adding a new IPC handler

1. Add the handler in `ipcHandlers.js`, channel name `<entity>:<action>`, wrapped in `wrap(...)`, returning `{ success, ... }` or `{ error }`.
2. Add the channel string to `ALLOWED_CHANNELS` in `preload.js` — the generic `window.api.invoke()` silently rejects anything not listed, by design (this closed a prior security audit finding).
3. Add a shorthand method on the `exposed` object in `preload.js` for ergonomics (e.g. `exposed.getProducts = (p) => ipcRenderer.invoke('products:getAll', p)`).
4. For main→renderer push events (progress, live counts), use `mainWindow.webContents.send('channel', data)` in the main process and expose an `onX(cb)` / `offX()` pair in `preload.js` (see `onNotificationCountUpdate`, `onMarathiBatchStart` for the pattern).
5. Validate input types in the handler — IPC payloads are not currently type-checked before hitting SQL (parameterized queries prevent injection, but bad types can crash a handler).
