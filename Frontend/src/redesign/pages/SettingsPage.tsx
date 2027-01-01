import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, paths } from '../api/endpoints';
import { describeError } from '../api/http';
import type { ClientToken, CreatedClientToken } from '../api/types';
import { backupFileName, importSummary } from '../data/backup';
import { useShowProgress } from '../data/progressPref';
import { invalidate } from '../data/store';
import { useApi } from '../data/useApi';
import { ThemeSwitch } from '../shell/ThemeSwitch';
import { Async } from '../ui/states';
import { Checkbox, ToggleSwitch } from '../ui/Toggle';
import './settings.css';
import { usePageTitle } from '../ui/usePageTitle';

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

type Note = { tone: 'ok' | 'error'; text: string } | null;

const ALL_SCOPES = [
  { id: 'read', label: 'Read library' },
  { id: 'moments:write', label: 'Save moments' },
  { id: 'sessions:write', label: 'Track watch sessions' },
  { id: 'external-ids:write', label: 'Link streaming IDs' },
  { id: 'mcp', label: 'MCP access' },
] as const;

const DEFAULT_SCOPES = ['read', 'moments:write', 'sessions:write', 'external-ids:write'];

function ConnectedAppsSection() {
  const tokens = useApi<ClientToken[]>(paths.clientTokens());
  const [name, setName] = useState('');
  const [scopes, setScopes] = useState<string[]>(DEFAULT_SCOPES);
  const [created, setCreated] = useState<CreatedClientToken | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleScope = (scope: string, checked: boolean) => {
    setScopes((prev) => (checked ? (prev.includes(scope) ? prev : [...prev, scope]) : prev.filter((s) => s !== scope)));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy || scopes.length === 0) return;
    setBusy(true);
    setError(null);
    setCreated(null);
    setCopied(false);
    try {
      const next = await api.clientTokens.create({ name: name.trim(), scopes });
      setCreated(next);
      setName('');
      await invalidate(paths.clientTokens());
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async (token: ClientToken) => {
    setBusy(true);
    setError(null);
    try {
      await api.clientTokens.revoke(token.id);
      await invalidate(paths.clientTokens());
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async () => {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.token);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section>
      <h2>Connected apps</h2>
      <p className="dim">
        Lets the browser extension or an AI assistant (MCP) use your journal. Each app gets its own token, which you
        copy into it; take it back here at any time.
      </p>

      <form className="token-form" onSubmit={(e) => void handleCreate(e)}>
        <div className="token-form-row">
          <label className="visually-hidden" htmlFor="token-name">
            Token name
          </label>
          <input
            id="token-name"
            className="field"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Which app is it for?"
            disabled={busy}
          />
          <button type="submit" className="btn btn-primary" disabled={busy || !name.trim() || scopes.length === 0}>
            {busy ? 'Creating…' : 'Create token'}
          </button>
        </div>

        <fieldset className="token-scopes">
          <legend className="label">What it may do</legend>
          {ALL_SCOPES.map((s) => (
            <Checkbox
              key={s.id}
              className="token-scope-chip"
              checked={scopes.includes(s.id)}
              onChange={(checked) => toggleScope(s.id, checked)}
              label={s.label}
              disabled={busy}
            />
          ))}
        </fieldset>
      </form>

      {created && (
        <div className="token-reveal" role="status">
          <p>
            <strong>Copy this token now</strong> — it won’t be shown again:
          </p>
          <div className="token-reveal-row">
            <code>{created.token}</code>
            <button type="button" className="btn" onClick={() => void handleCopy()}>
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>
      )}

      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}

      <Async
        resource={tokens}
        isEmpty={(list) => list.length === 0}
        empty="No apps connected yet."
      >
        {(list) => (
          <ul className="token-list">
            {list.map((token) => (
              <li key={token.id} className={`token-row${token.is_active ? '' : ' is-revoked'}`}>
                <div className="token-info">
                  <strong>{token.name}</strong>
                  <span className="dim token-meta">
                    <code>{token.prefix}…</code> · {token.scopes.join(', ') || 'no scopes'}
                    {token.revoked_at ? ' · Revoked' : ''}
                  </span>
                </div>
                {token.is_active && (
                  <button type="button" className="btn" disabled={busy} onClick={() => void handleRevoke(token)}>
                    Revoke<span className="visually-hidden"> {token.name}</span>
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Async>
    </section>
  );
}

/** Settings: the theme, and a backup you can download and bring back. */
export function SettingsPage() {
  usePageTitle('Settings');
  const [busy, setBusy] = useState<'json' | 'markdown' | 'import' | null>(null);
  const [note, setNote] = useState<Note>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [showProgress, setShowProgress] = useShowProgress();

  const exportAs = async (kind: 'json' | 'markdown') => {
    setBusy(kind);
    setNote(null);
    try {
      if (kind === 'json') {
        const data = await api.backup.exportJson();
        download(backupFileName('json'), JSON.stringify(data, null, 2), 'application/json');
      } else {
        const { content } = await api.backup.exportMarkdown();
        download(backupFileName('markdown'), content, 'text/markdown');
      }
      setNote({ tone: 'ok', text: 'Downloaded.' });
    } catch (error) {
      setNote({ tone: 'error', text: describeError(error) });
    } finally {
      setBusy(null);
    }
  };

  const importFile = async (file: File) => {
    setBusy('import');
    setNote(null);
    try {
      let data: unknown;
      try {
        data = JSON.parse(await file.text());
      } catch {
        throw new Error(`${file.name} isn’t a JSON backup.`);
      }
      const { imported } = await api.backup.importJson(data);
      await invalidate('/');
      setNote({ tone: 'ok', text: importSummary(imported) });
    } catch (error) {
      setNote({ tone: 'error', text: describeError(error) });
    } finally {
      setBusy(null);
      if (picker.current) picker.current.value = '';
    }
  };

  return (
    <main className="page settings">
      <h1>Settings</h1>

      <section>
        <h2>Appearance</h2>
        <ThemeSwitch />
        <p className="dim">System follows your device’s light or dark setting.</p>
      </section>

      <section>
        <h2>Progress</h2>
        <ToggleSwitch
          className="settings-toggle"
          checked={showProgress}
          onChange={setShowProgress}
          label="Show XP and streak"
        />
        <p className="dim">
          Shows your level and streak in the top bar and on Me. Turning this off keeps your watch counts, heatmap,
          scores, and recap visible.
        </p>
      </section>

      <section>
        <h2>Pictures</h2>
        <p className="dim">Look up covers and portraits on MyAnimeList for the shows and characters that have none.</p>
        <Link className="btn" to="/settings/find-art">
          Find art
        </Link>
      </section>

      <ConnectedAppsSection />

      <section>
        <h2>Backup</h2>
        <p className="dim">
          The JSON backup holds your shows, seasons, movies, episode thoughts, lessons, characters, moments, rankings,
          lists and watched episodes. Images stay in your library: the backup names them but doesn’t copy them.
        </p>
        <div className="actions">
          <button type="button" className="btn" disabled={busy !== null} onClick={() => void exportAs('json')}>
            {busy === 'json' ? 'Preparing…' : 'Download backup (JSON)'}
          </button>
          <button type="button" className="btn" disabled={busy !== null} onClick={() => void exportAs('markdown')}>
            {busy === 'markdown' ? 'Preparing…' : 'Download as Markdown'}
          </button>
        </div>

        <h3>Bring a backup back</h3>
        <p className="dim">Adds what’s missing from a JSON backup. Nothing you already have is changed or removed.</p>
        <input
          ref={picker}
          id="settings-import"
          hidden
          type="file"
          accept="application/json,.json"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void importFile(file);
          }}
        />
        <button type="button" className="btn" disabled={busy !== null} onClick={() => picker.current?.click()}>
          {busy === 'import' ? 'Importing…' : 'Choose a backup file…'}
        </button>
        {note && (
          <p
            className={note.tone === 'error' ? 'field-error' : 'settings-ok'}
            role={note.tone === 'error' ? 'alert' : 'status'}
          >
            {note.text}
          </p>
        )}
      </section>
    </main>
  );
}
