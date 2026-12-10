import {
  ActionPanel, Action, List, Form, Icon, Color,
  useNavigation, closeMainWindow, confirmAlert, Alert, showToast, Toast,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import {
  listSessions, switchToSession, createSession, renameSession, killSession, tildify, RexSession,
} from "./rex";

// Raycast version of the tmux Sessions command (Neovim Opener extension), for Rex.

async function createAndSwitch(name: string, cwd?: string) {
  try {
    const id = await createSession(name, cwd);
    await switchToSession(id);
    await closeMainWindow();
  } catch (err) {
    await showToast({ style: Toast.Style.Failure, title: "Create failed", message: String(err) });
  }
}

// ── Forms ─────────────────────────────────────────────────────────────────────

function RenameForm({ session, onDone }: { session: RexSession; onDone: () => void }) {
  const { pop } = useNavigation();

  async function handleSubmit(values: { newName: string }) {
    const name = values.newName.trim();
    if (!name || name === session.label) { pop(); return; }
    try {
      await renameSession(session.id, name);
      onDone();
      pop();
    } catch (err) {
      await showToast({ style: Toast.Style.Failure, title: "Rename failed", message: String(err) });
    }
  }

  return (
    <Form
      navigationTitle={`Rename "${session.label}"`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Rename" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField id="newName" title="New name" defaultValue={session.label} />
    </Form>
  );
}

function CreateInFolderForm({ defaultName }: { defaultName: string }) {
  async function handleSubmit(values: { name: string; folder: string[] }) {
    const name = values.name.trim();
    if (!name) {
      await showToast({ style: Toast.Style.Failure, title: "A session name is required" });
      return;
    }
    await createAndSwitch(name, values.folder?.[0]);
  }

  return (
    <Form
      navigationTitle="New Rex Session in Folder"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Session" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField id="name" title="Session name" defaultValue={defaultName} />
      <Form.FilePicker
        id="folder"
        title="Start in"
        allowMultipleSelection={false}
        canChooseDirectories
        canChooseFiles={false}
      />
    </Form>
  );
}

// ── Session item ──────────────────────────────────────────────────────────────

function SessionItem({ session, onMutate }: { session: RexSession; onMutate: () => void }) {
  const { push } = useNavigation();

  async function handleSwitch() {
    try {
      await switchToSession(session.id);
      await closeMainWindow();
    } catch (err) {
      await showToast({ style: Toast.Style.Failure, title: "Switch failed", message: String(err) });
    }
  }

  async function handleKill() {
    const confirmed = await confirmAlert({
      title: `Kill "${session.label}"?`,
      message: `All ${session.panes} pane${session.panes !== 1 ? "s" : ""} in this session will be closed.`,
      primaryAction: { title: "Kill", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    try {
      await killSession(session.id);
      onMutate();
    } catch (err) {
      await showToast({ style: Toast.Style.Failure, title: "Kill failed", message: String(err) });
    }
  }

  const accessories: List.Item.Accessory[] = [
    ...(session.program ? [{ tag: { value: session.program, color: Color.Purple }, tooltip: "Program in the focused pane" }] : []),
    ...(session.tabs.length > 0 ? [{ text: session.tabs.join(" · "), tooltip: "Named tabs" }] : []),
    { text: `${session.panes}p`, tooltip: `${session.panes} pane${session.panes !== 1 ? "s" : ""}` },
  ];

  return (
    <List.Item
      icon={Icon.Terminal}
      title={session.label}
      subtitle={session.cwd ? tildify(session.cwd) : undefined}
      keywords={[...session.tabs, session.cwd ?? "", session.program ?? ""].filter(Boolean)}
      accessories={accessories}
      actions={
        <ActionPanel>
          <Action title="Switch To" icon={Icon.ArrowRight} onAction={handleSwitch} />
          <Action
            title="Rename"
            icon={Icon.Pencil}
            shortcut={{ modifiers: ["cmd"], key: "r" }}
            onAction={() => push(<RenameForm session={session} onDone={onMutate} />)}
          />
          <Action
            title="Kill Session"
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            shortcut={{ modifiers: ["ctrl"], key: "x" }}
            onAction={handleKill}
          />
          <Action
            title="New Session in Folder…"
            icon={Icon.NewFolder}
            shortcut={{ modifiers: ["cmd"], key: "n" }}
            onAction={() => push(<CreateInFolderForm defaultName="" />)}
          />
          {session.cwd && (
            <Action.CopyToClipboard
              title="Copy Folder Path"
              content={session.cwd}
              shortcut={{ modifiers: ["cmd", "shift"], key: "c" }}
            />
          )}
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
            onAction={onMutate}
          />
        </ActionPanel>
      }
    />
  );
}

// ── Main command ──────────────────────────────────────────────────────────────

export default function Command() {
  const [query, setQuery] = useState("");
  const { push } = useNavigation();
  const { data: sessions = [], isLoading, revalidate, error } = usePromise(listSessions, []);

  const q = query.trim().toLowerCase();
  const filtered = sessions.filter((s) =>
    !q || [s.label, s.cwd ?? "", s.program ?? "", ...s.tabs].some((f) => f.toLowerCase().includes(q))
  );
  const newName = query.trim();
  const exactMatch = sessions.some((s) => s.label === newName);

  return (
    <List
      isLoading={isLoading}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Switch to, or type a name to create…"
      filtering={false}
    >
      {error ? (
        <List.EmptyView icon={Icon.ExclamationMark} title="Can't reach Rex" description={String(error.message)} />
      ) : (
        <>
          {newName && !exactMatch && (
            <List.Item
              icon={Icon.Plus}
              title={`Create "${newName}"`}
              subtitle="New Rex session in ~"
              actions={
                <ActionPanel>
                  <Action title={`Create "${newName}"`} icon={Icon.Plus} onAction={() => createAndSwitch(newName)} />
                  <Action
                    title="Create in Folder…"
                    icon={Icon.NewFolder}
                    shortcut={{ modifiers: ["cmd"], key: "n" }}
                    onAction={() => push(<CreateInFolderForm defaultName={newName} />)}
                  />
                </ActionPanel>
              }
            />
          )}
          {filtered.map((s) => (
            <SessionItem key={s.id} session={s} onMutate={revalidate} />
          ))}
        </>
      )}
    </List>
  );
}
