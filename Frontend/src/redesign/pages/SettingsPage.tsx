import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/endpoints';
import { describeError } from '../api/http';
import { backupFileName, importSummary } from '../data/backup';
import { useShowProgress } from '../data/progressPref';
import { invalidate } from '../data/store';
import { ThemeSwitch } from '../shell/ThemeSwitch';
import './settings.css';

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

type Note = { tone: 'ok' | 'error'; text: string } | null;

/** Settings: the theme, and a backup you can download and bring back. */
export function SettingsPage() {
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
        <label className="settings-toggle">
          <input
            type="checkbox"
            checked={showProgress}
            onChange={(event) => setShowProgress(event.target.checked)}
          />
          <span>Show XP and streak</span>
        </label>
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
