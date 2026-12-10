# Rex (Raycast extension)

Rex terminal sessions from Raycast. The Rex version of the `tmux Sessions`
command in the Neovim Opener extension.

## Commands

- **Rex Sessions**: every Rex session with its pane count, the program and
  folder of its focused pane, and its named tabs.
  - Enter: switch to it (and bring Rex to the front)
  - Type a new name: "Create" item (⌘N: create in a chosen folder)
  - ⌘R: rename, ⌃X: kill (with confirmation), ⌘⇧C: copy folder, ⌘⇧R: refresh

Uses the `rex` CLI bundled in Rex Server.app (Raycast doesn't see your shell PATH).

## Development

```sh
npm install
npm run dev     # load / reload the extension in Raycast
npm run build
```
