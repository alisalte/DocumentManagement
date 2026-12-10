import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Alert, Button, Card, Checkbox, Dialog, Table, TBody, TD, TH, THead, TR, TextField } from '../../components/ui';
import { api, ApiError, type LegacyArchiveProbe, type LegacyExtraction, type LegacySqlConnection } from '../../lib/api';
import { formatDateTime } from '../../lib/dates';
import { formatBytes, formatNumber } from '../../lib/format';
import { describeError } from '../../strings';
import { backfill, describeLegacyError, legacy, legacyErrors, legacyStatusLabel } from './importStrings';

function describe(caught: unknown): string {
  const code = caught && typeof caught === 'object' && 'code' in caught ? String((caught as { code?: string }).code) : '';
  return legacyErrors[code] ?? describeError(caught);
}

const emptyConnection: LegacySqlConnection = {
  server: '',
  database: 'ArchiveSaman',
  user: '',
  password: '',
  encrypt: true,
  trustServerCertificate: true,
  name: '',
};

function percent(copy: LegacyExtraction): number {
  if (copy.status === 'Completed') return 100;
  if (copy.bytesTotal > 0) return Math.min(100, Math.floor((copy.bytesDone / copy.bytesTotal) * 100));
  return copy.filesTotal > 0 ? Math.min(100, Math.floor((copy.filesDone / copy.filesTotal) * 100)) : 0;
}

/**
 * Copying the old archive straight from its SQL Server: connect, see what is there, copy every
 * file into the import staging folder, then continue with the ordinary import job below.
 */
export function LegacySqlPanel({
  canManage,
  onOpenJob,
  onNotice,
}: {
  canManage: boolean;
  onOpenJob: (jobId: string) => void;
  onNotice: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<LegacySqlConnection>(emptyConnection);
  const [probe, setProbe] = useState<LegacyArchiveProbe | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resuming, setResuming] = useState<LegacyExtraction | null>(null);

  const copies = useQuery({
    queryKey: ['legacy-sql'],
    queryFn: api.imports.legacySql.list,
    refetchInterval: (query) =>
      query.state.data?.some((copy) => copy.status === 'Queued' || copy.status === 'Running') ? 2_000 : 15_000,
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['legacy-sql'] });
    await queryClient.invalidateQueries({ queryKey: ['imports'] });
  };

  const connection = (): LegacySqlConnection => ({
    ...form,
    server: form.server.trim(),
    database: form.database.trim(),
    user: form.user?.trim() || null,
    password: form.password || null,
    name: form.name?.trim() || null,
  });

  const test = async () => {
    setBusy(true);
    setFormError(null);
    setProbe(null);
    try {
      setProbe(await api.imports.legacySql.test(connection()));
    } catch (caught) {
      setFormError(describe(caught));
    } finally {
      setBusy(false);
    }
  };

  const start = async () => {
    if (probe && !window.confirm(legacy.confirmStart(formatNumber(probe.files), formatBytes(probe.bytes)))) return;
    setBusy(true);
    setFormError(null);
    try {
      await api.imports.legacySql.start(connection());
      setOpen(false);
      setProbe(null);
      // The password leaves the browser's memory with the form.
      setForm({ ...emptyConnection, server: form.server, database: form.database, user: form.user });
      onNotice(legacy.started);
      await refresh();
    } catch (caught) {
      setFormError(describe(caught));
    } finally {
      setBusy(false);
    }
  };

  const act = async (action: () => Promise<unknown>, success: string) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      onNotice(success);
      await refresh();
    } catch (caught) {
      setError(describe(caught));
    } finally {
      setBusy(false);
    }
  };

  const ready = form.server.trim() && form.database.trim();

  return (
    <Card className="space-y-4 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-ink-900">{legacy.title}</h2>
          <p className="mt-1 text-sm text-paper-600">{legacy.subtitle}</p>
        </div>
        {canManage && (
          <Button
            onClick={() => {
              setProbe(null);
              setFormError(null);
              setOpen(true);
            }}
            disabled={busy}
          >
            {legacy.connect}
          </Button>
        )}
      </div>

      {error && <Alert severity="error">{error}</Alert>}

      {!copies.data?.length ? (
        !copies.isLoading && <p className="text-sm text-paper-600">{legacy.empty}</p>
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <THead>
              <TR>
                <TH>{legacy.copies}</TH>
                <TH>{legacy.status}</TH>
                <TH>{legacy.progress}</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {copies.data.map((copy) => {
                const failure = describeLegacyError(copy.lastError);
                const live = (copy.status === 'Queued' || copy.status === 'Running') && !copy.interrupted;
                return (
                  <TR key={copy.id}>
                    <TD className="align-top">
                      <div className="font-medium" dir="auto">
                        {copy.name}
                      </div>
                      <div className="text-xs text-paper-500" dir="ltr">
                        {copy.name === `${copy.database} @ ${copy.server}` ? '' : `${copy.database} @ ${copy.server} `}
                        {copy.sqlUser ? `(${copy.sqlUser})` : ''}
                      </div>
                      <div className="text-xs text-paper-500">{formatDateTime(copy.createdAt)}</div>
                    </TD>
                    <TD className="align-top">
                      {copy.interrupted ? legacy.interrupted : legacyStatusLabel(copy.status)}
                      {failure && (
                        <div className="mt-1 max-w-md text-xs text-red-700" title={copy.lastError ?? undefined}>
                          {failure}
                        </div>
                      )}
                      {copy.status === 'Completed' && (
                        <div className="mt-1 max-w-md text-xs text-paper-600">{legacy.nextStep}</div>
                      )}
                      {copy.warnings && (
                        <details className="mt-1 text-xs text-paper-600">
                          <summary className="cursor-pointer">{legacy.warnings}</summary>
                          <pre className="whitespace-pre-wrap" dir="ltr">
                            {copy.warnings}
                          </pre>
                        </details>
                      )}
                    </TD>
                    <TD className="min-w-48 align-top">
                      <div
                        className="h-2 w-full overflow-hidden rounded bg-paper-200"
                        role="progressbar"
                        aria-valuenow={percent(copy)}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        <div className="h-full bg-seafoam-600 transition-all" style={{ width: `${percent(copy)}%` }} />
                      </div>
                      <div className="mt-1 text-xs text-paper-600">
                        {formatNumber(percent(copy))}٪ · {formatNumber(copy.filesDone)} از {formatNumber(copy.filesTotal)}{' '}
                        فایل
                      </div>
                      <div className="text-xs text-paper-600">
                        {formatBytes(copy.bytesDone)} از {formatBytes(copy.bytesTotal)}
                      </div>
                      {(copy.filesReused > 0 || copy.filesEmpty > 0) && (
                        <div className="text-xs text-paper-500">
                          {[
                            copy.filesReused > 0 ? `${legacy.reused}: ${formatNumber(copy.filesReused)}` : null,
                            copy.filesEmpty > 0 ? `${legacy.emptyRows}: ${formatNumber(copy.filesEmpty)}` : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      )}
                    </TD>
                    <TD className="align-top">
                      <div className="flex flex-wrap gap-2">
                        {copy.importJobId && (
                          <Button size="sm" variant="outline" onClick={() => onOpenJob(copy.importJobId!)}>
                            {legacy.openJob}
                          </Button>
                        )}
                        {canManage && live && !copy.cancelRequested && (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busy}
                            onClick={() => {
                              if (!window.confirm(legacy.confirmStop)) return;
                              void act(() => api.imports.legacySql.cancel(copy.id), legacy.stopped);
                            }}
                          >
                            {legacy.stop}
                          </Button>
                        )}
                        {canManage && copy.canResume && (
                          <Button size="sm" disabled={busy} onClick={() => setResuming(copy)}>
                            {legacy.resume}
                          </Button>
                        )}
                      </div>
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        </div>
      )}

      <Dialog
        open={open}
        onClose={() => !busy && setOpen(false)}
        title={legacy.connect}
        maxWidth="lg"
        footer={
          <>
            <Button variant="ghost" disabled={busy} onClick={() => setOpen(false)}>
              انصراف
            </Button>
            <Button variant="outline" disabled={busy || !ready} onClick={() => void test()}>
              {busy && !probe ? legacy.testing : legacy.test}
            </Button>
            <Button disabled={busy || !probe || probe.files === 0} onClick={() => void start()}>
              {legacy.start}
            </Button>
          </>
        }
      >
        <form
          className="space-y-3"
          autoComplete="off"
          onSubmit={(event) => {
            event.preventDefault();
            if (ready) void test();
          }}
        >
          <TextField
            label={legacy.server}
            helperText={legacy.serverHint}
            value={form.server}
            dir="ltr"
            required
            onChange={(event) => {
              setProbe(null);
              setForm({ ...form, server: event.target.value });
            }}
          />
          <TextField
            label={legacy.database}
            value={form.database}
            dir="ltr"
            required
            onChange={(event) => {
              setProbe(null);
              setForm({ ...form, database: event.target.value });
            }}
          />
          <TextField
            label={legacy.user}
            helperText={legacy.userHint}
            value={form.user ?? ''}
            dir="ltr"
            autoComplete="off"
            onChange={(event) => {
              setProbe(null);
              setForm({ ...form, user: event.target.value });
            }}
          />
          <TextField
            label={legacy.password}
            helperText={legacy.passwordHint}
            type="password"
            value={form.password ?? ''}
            dir="ltr"
            autoComplete="new-password"
            onChange={(event) => {
              setProbe(null);
              setForm({ ...form, password: event.target.value });
            }}
          />
          <Checkbox
            label={legacy.encrypt}
            checked={form.encrypt}
            onChange={(event) => {
              setProbe(null);
              setForm({ ...form, encrypt: event.target.checked });
            }}
          />
          <p className="-mt-2 text-xs text-paper-500">{legacy.encryptHint}</p>
          <Checkbox
            label={legacy.trust}
            checked={form.trustServerCertificate}
            onChange={(event) => setForm({ ...form, trustServerCertificate: event.target.checked })}
          />
          <TextField
            label={legacy.name}
            value={form.name ?? ''}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
          />
          <button type="submit" hidden />
        </form>

        {formError && (
          <Alert severity="error" className="mt-3">
            {formError}
          </Alert>
        )}
        {probe && (
          <Alert severity="success" className="mt-3">
            {legacy.probeOk(formatNumber(probe.files), formatBytes(probe.bytes), probe.serverVersion)}
            <ul className="mt-2 list-disc ps-5 text-xs">
              {probe.tables.map((table) => (
                <li key={table.table} dir="ltr" className="text-start">
                  {table.table}:{' '}
                  {table.exists
                    ? `${formatNumber(table.rows)} rows${table.files ? `, ${formatNumber(table.files)} files, ${formatBytes(table.bytes)}` : ''}`
                    : legacy.tableMissing}
                </li>
              ))}
            </ul>
          </Alert>
        )}
      </Dialog>

      {resuming && (
        <ResumeDialog
          copy={resuming}
          onClose={() => setResuming(null)}
          onResumed={async () => {
            setResuming(null);
            onNotice(legacy.resumed);
            await refresh();
          }}
        />
      )}

      <BackfillSection latest={copies.data?.[0]} onNotice={onNotice} />
    </Card>
  );
}

const backfillTerminal = ['Completed', 'Failed', 'Cancelled'];

/**
 * The fields & category backfill: re-reads the old archive's metadata and grouping tree onto
 * the documents that were already imported, started with a button instead of a console command.
 */
function BackfillSection({
  latest,
  onNotice,
}: {
  latest?: LegacyExtraction;
  onNotice: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ server: '', database: 'ArchiveSaman', user: '', password: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Prefill the connection from the most recent copy; the password is never stored.
  useEffect(() => {
    if (!latest) return;
    setForm((current) => ({
      ...current,
      server: current.server || latest.server,
      database: current.database === 'ArchiveSaman' && latest.database ? latest.database : current.database,
      user: current.user || latest.sqlUser || '',
    }));
  }, [latest]);

  const status = useQuery({
    queryKey: ['legacy-backfill'],
    queryFn: api.imports.legacySql.backfillStatus,
    refetchInterval: (query) =>
      query.state.data && !backfillTerminal.includes(query.state.data.phase) ? 2_000 : 15_000,
  });

  const current = status.data ?? null;
  const running = current !== null && !backfillTerminal.includes(current.phase);

  const start = async (dryRun: boolean) => {
    if (!dryRun && !window.confirm(backfill.confirmRun)) return;
    setBusy(true);
    setError(null);
    try {
      await api.imports.legacySql.backfillStart({
        server: form.server.trim(),
        database: form.database.trim(),
        user: form.user.trim() || null,
        password: form.password || null,
        encrypt: true,
        trustServerCertificate: true,
        dryRun,
      });
      // The password leaves the browser's memory with the form.
      setForm((currentForm) => ({ ...currentForm, password: '' }));
      onNotice(backfill.started);
      await queryClient.invalidateQueries({ queryKey: ['legacy-backfill'] });
    } catch (caught) {
      setError(
        caught instanceof ApiError && caught.code === 'legacy_backfill.already_running'
          ? backfill.alreadyRunning
          : describe(caught),
      );
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    if (!window.confirm(backfill.confirmStop)) return;
    setBusy(true);
    try {
      await api.imports.legacySql.backfillCancel();
      onNotice(backfill.stopped);
      await queryClient.invalidateQueries({ queryKey: ['legacy-backfill'] });
    } catch (caught) {
      setError(describe(caught));
    } finally {
      setBusy(false);
    }
  };

  const ready = form.server.trim() && form.database.trim();
  const percent =
    current && current.sanadsTotal > 0
      ? Math.min(100, Math.floor((current.sanadsProcessed / current.sanadsTotal) * 100))
      : 0;

  return (
    <div className="mt-6 border-t border-paper-200 pt-4">
      <h3 className="text-base font-semibold text-ink-900">{backfill.title}</h3>
      <p className="mt-1 text-sm text-paper-600">{backfill.subtitle}</p>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <TextField
          label={legacy.server}
          value={form.server}
          dir="ltr"
          required
          onChange={(event) => setForm({ ...form, server: event.target.value })}
        />
        <TextField
          label={legacy.database}
          value={form.database}
          dir="ltr"
          required
          onChange={(event) => setForm({ ...form, database: event.target.value })}
        />
        <TextField
          label={legacy.user}
          value={form.user}
          dir="ltr"
          autoComplete="off"
          onChange={(event) => setForm({ ...form, user: event.target.value })}
        />
        <TextField
          label={legacy.password}
          helperText={backfill.passwordHint}
          type="password"
          value={form.password}
          dir="ltr"
          autoComplete="new-password"
          onChange={(event) => setForm({ ...form, password: event.target.value })}
        />
      </div>

      {error && (
        <Alert severity="error" className="mt-3">
          {error}
        </Alert>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="outline" disabled={busy || running || !ready} onClick={() => void start(true)}>
          {backfill.dryRun}
        </Button>
        <Button disabled={busy || running || !ready} onClick={() => void start(false)}>
          {backfill.run}
        </Button>
      </div>

      {current && (
        <div className="mt-4 rounded-lg border border-paper-200 bg-paper-50 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-medium text-ink-900">
              {backfill.statusTitle} — {backfill.phaseLabel(current.phase)}
              {current.dryRun && (
                <span className="ms-2 rounded bg-seafoam-100 px-1.5 py-0.5 text-xs text-seafoam-800">
                  {backfill.dryRunBadge}
                </span>
              )}
            </div>
            <div className="text-xs text-paper-500" dir="ltr">
              {current.target} · {formatDateTime(current.startedAt)}
            </div>
          </div>

          <div className="mt-2 text-xs text-paper-600">
            {backfill.matched(formatNumber(current.matchedDocuments), formatNumber(current.matchedSanads))}
            {' · '}
            {backfill.remaining(formatNumber(current.sanadsTotal))}
          </div>

          {current.phase === 'Applying' && (
            <>
              <div
                className="mt-2 h-2 w-full overflow-hidden rounded bg-paper-200"
                role="progressbar"
                aria-valuenow={percent}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div className="h-full bg-seafoam-600 transition-all" style={{ width: `${percent}%` }} />
              </div>
              <div className="mt-1 text-xs text-paper-600">
                {backfill.progress(formatNumber(current.sanadsProcessed), formatNumber(current.sanadsTotal))} (
                {formatNumber(percent)}٪)
              </div>
            </>
          )}

          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-paper-600">
            <span>
              {current.dryRun ? backfill.metadataWould : backfill.metadata}:{' '}
              {formatNumber(current.dryRun ? current.fieldsWouldAdd : current.metadataDone)}
            </span>
            <span>
              {backfill.moves}: {formatNumber(current.categoryMoves)}
            </span>
            <span>
              {backfill.skipped}: {formatNumber(current.skipped)}
            </span>
            <span>
              {backfill.failed}: {formatNumber(current.failed)}
            </span>
            {current.typesExtended > 0 && (
              <span>
                {backfill.types}: {formatNumber(current.typesExtended)}
              </span>
            )}
            {current.foldersCreated > 0 && (
              <span>
                {backfill.foldersCreated}: {formatNumber(current.foldersCreated)}
              </span>
            )}
            {current.foldersMoved > 0 && (
              <span>
                {backfill.foldersMoved}: {formatNumber(current.foldersMoved)}
              </span>
            )}
          </div>

          {current.sampleFolders.length > 0 && (
            <details className="mt-2 text-xs text-paper-600">
              <summary className="cursor-pointer">{backfill.sampleFolders}</summary>
              <pre className="whitespace-pre-wrap" dir="ltr">
                {current.sampleFolders.join('\n')}
              </pre>
            </details>
          )}

          {current.phase === 'Completed' && current.emptyOldFolders > 0 && (
            <p className="mt-2 text-xs text-paper-600">
              {backfill.emptyOld(formatNumber(current.emptyOldFolders))}
              {current.emptyOldFolderNames.length > 0 && (
                <span className="block" dir="rtl">
                  {current.emptyOldFolderNames.slice(0, 5).join(' · ')}
                </span>
              )}
            </p>
          )}

          {current.error && (
            <Alert severity="error" className="mt-2">
              {backfill.error}: {current.error}
            </Alert>
          )}

          {current.failures.length > 0 && (
            <details className="mt-2 text-xs text-red-700" open={current.phase === 'Failed'}>
              <summary className="cursor-pointer">
                {backfill.failures} ({formatNumber(current.failed)})
              </summary>
              <ul className="mt-1 list-disc ps-5">
                {current.failures.map((failure) => (
                  <li key={failure}>{failure}</li>
                ))}
              </ul>
            </details>
          )}

          {running && (
            <div className="mt-3">
              <Button size="sm" variant="ghost" disabled={busy || current.cancelRequested} onClick={() => void cancel()}>
                {legacy.stop}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ResumeDialog({
  copy,
  onClose,
  onResumed,
}: {
  copy: LegacyExtraction;
  onClose: () => void;
  onResumed: () => Promise<void>;
}) {
  const [user, setUser] = useState(copy.sqlUser ?? '');
  const [password, setPassword] = useState('');
  const [encrypt, setEncrypt] = useState(true);
  const [trust, setTrust] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resume = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.imports.legacySql.resume(copy.id, {
        user: user.trim() || null,
        password: password || null,
        encrypt,
        trustServerCertificate: trust,
      });
      await onResumed();
    } catch (caught) {
      setError(describe(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onClose={() => !busy && onClose()}
      title={legacy.resumeTitle}
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            انصراف
          </Button>
          <Button disabled={busy} onClick={() => void resume()}>
            {legacy.resume}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-paper-600" dir="ltr">
          {copy.database} @ {copy.server}
        </p>
        <p className="text-sm text-paper-600">{legacy.resumeHint}</p>
        <TextField label={legacy.user} value={user} dir="ltr" onChange={(event) => setUser(event.target.value)} />
        <TextField
          label={legacy.password}
          type="password"
          value={password}
          dir="ltr"
          autoComplete="new-password"
          onChange={(event) => setPassword(event.target.value)}
        />
        <Checkbox label={legacy.encrypt} checked={encrypt} onChange={(event) => setEncrypt(event.target.checked)} />
        <Checkbox label={legacy.trust} checked={trust} onChange={(event) => setTrust(event.target.checked)} />
        {error && <Alert severity="error">{error}</Alert>}
      </div>
    </Dialog>
  );
}
