import { execFile } from "child_process";
import * as fs from "fs";
import * as os from "os";

// The rex CLI lives inside Rex's app bundle and isn't on Raycast's PATH.
const REX_BUNDLED = `${os.homedir()}/Library/Application Support/com.superlogical.rex/RexServer/Versions/Current/Rex Server.app/Contents/MacOS/rex`;
const REX = fs.existsSync(REX_BUNDLED) ? REX_BUNDLED : "rex";

// Explicit PATH because Raycast doesn't source .zshrc.
const SHELL_ENV = {
  HOME: os.homedir(),
  PATH: ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin"].join(":"),
};

// ── Types ─────────────────────────────────────────────────────────────────────

export interface RexSession {
  id: string;
  label: string;
  panes: number;
  tabs: string[];       // tabs you named (Rex's automatic "Window 1a2b3c4d" labels are left out)
  activeTab?: string;
  cwd?: string;         // folder of the focused pane in the active tab
  program?: string;     // program running there, e.g. "nvim", "zsh"
}

// ── Internal helpers ──────────────────────────────────────────────────────────

function rex(args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(REX, ["--autostart=false", ...args], { env: SHELL_ENV, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) { reject(new Error((stderr || err.message).trim())); return; }
      resolve(stdout);
    });
  });
}

// Runs inside one session (rex do -s SESSION): a script only sees the session it's attached to.
const SESSION_INFO_SCRIPT = `
local TERMINAL = "com.superlogical.terminal"
local v = rex.session.view{}
if not v then return nil end
local s = { label = v.label or "", tabs = {}, panes = 0 }
for _, w in ipairs(v.windows or {}) do
  for _, layer in ipairs(w.layers or {}) do s.panes = s.panes + #(layer.blocks or {}) end
  s.tabs[#s.tabs + 1] = w.label or ""
  if w.window_id == v.active_window_id then
    s.active_tab = w.label or ""
    if w.focused_block_id then
      local p = rex.block.call(TERMINAL, "process", { block_id = w.focused_block_id })
      if p and p.foreground then s.cwd = p.foreground.cwd; s.program = p.foreground.name end
    end
  end
end
return s
`;

const AUTO_TAB_LABEL = /^Window [0-9a-f]{8}$/;

interface SessionInfo {
  label?: string;
  tabs?: string[] | Record<string, never>; // Lua's empty table encodes as {}
  panes?: number;
  active_tab?: string;
  cwd?: string | null;
  program?: string | null;
}

async function sessionInfo(id: string, label: string): Promise<RexSession> {
  try {
    const info = JSON.parse(await rex(["do", "-s", id, "-e", SESSION_INFO_SCRIPT, "--json"])) as SessionInfo | null;
    const tabs = Array.isArray(info?.tabs) ? info.tabs : [];
    return {
      id,
      label: info?.label || label,
      panes: info?.panes ?? 0,
      tabs: tabs.filter((t) => t && !AUTO_TAB_LABEL.test(t)),
      activeTab: info?.active_tab && !AUTO_TAB_LABEL.test(info.active_tab) ? info.active_tab : undefined,
      cwd: info?.cwd ?? undefined,
      program: info?.program ?? undefined,
    };
  } catch {
    return { id, label, panes: 0, tabs: [] };
  }
}

// The Rex app connected to the server: switching sessions is something the app does.
async function appClientId(): Promise<string> {
  const { clients = [] } = JSON.parse(await rex(["client", "ls", "--json"])) as {
    clients?: { client_id: string; connection_state: string; info?: { kind?: string } }[];
  };
  const app = clients.find((c) => c.info?.kind === "app" && c.connection_state === "connected");
  if (!app) throw new Error("The Rex app isn't running");
  return app.client_id;
}

// ── Sessions ──────────────────────────────────────────────────────────────────

export async function listSessions(): Promise<RexSession[]> {
  const { sessions = [] } = JSON.parse(await rex(["ls", "--json"])) as {
    sessions?: { session_id: string; label: string }[];
  };
  return Promise.all(sessions.map((s) => sessionInfo(s.session_id, s.label)));
}

export async function switchToSession(id: string): Promise<void> {
  const client = await appClientId();
  await rex(["-C", client, "do", "session.select", `session_id=${id}`]);
  execFile("open", ["-a", "Rex"], { env: SHELL_ENV });
}

export async function createSession(name: string, cwd?: string): Promise<string> {
  const args = ["new", name, "--json"];
  if (cwd) args.push("--cwd", cwd);
  const { session_id } = JSON.parse(await rex(args)) as { session_id: string };
  return session_id;
}

export async function renameSession(id: string, label: string): Promise<void> {
  await rex(["api", "call", "-s", id, "session.set_label", JSON.stringify({ label })]);
}

export async function killSession(id: string): Promise<void> {
  await rex(["kill", id]);
}

export function tildify(p: string): string {
  const home = os.homedir();
  return p.startsWith(home) ? "~" + p.slice(home.length) : p;
}
