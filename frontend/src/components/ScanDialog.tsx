import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, buttonClasses, Dialog, Select, Spinner } from './ui';
import {
  buildPdf,
  discardJob,
  findAgent,
  jobInfo,
  listScanners,
  pageUrl,
  scanMore,
  startScan,
  stopBatch,
  type ScanBatchOptions,
  type ScannerDevice,
} from '../lib/scanner';

interface Props {
  open: boolean;
  onClose: () => void;
  /** The scanned pages as one PDF file, ready for the normal upload flow. */
  onDone: (file: File) => void;
}

type Phase = 'probing' | 'no-agent' | 'ready' | 'scanning';

/**
 * «اسکن از دستگاه»: talks to the DMS Scan Agent running on this PC. Lists the scanners,
 * starts right away when there is only one, shows each page as it arrives (feeder scanners
 * deliver a whole stack), lets the user drop pages, scan more stacks, and finally hands a
 * single PDF to the document form.
 */
export function ScanDialog({ open, onClose, onDone }: Props) {
  const [phase, setPhase] = useState<Phase>('probing');
  const [agent, setAgent] = useState<string | null>(null);
  const [devices, setDevices] = useState<ScannerDevice[]>([]);
  const [deviceId, setDeviceId] = useState('');
  const [source, setSource] = useState<ScanBatchOptions['source']>('auto');
  const [dpi, setDpi] = useState(300);
  const [color, setColor] = useState<ScanBatchOptions['color']>('color');
  const [jobId, setJobId] = useState<string | null>(null);
  const [jobError, setJobError] = useState<string | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [kept, setKept] = useState<number[]>([]);
  const [thumbs, setThumbs] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const thumbsRef = useRef<Record<number, string>>({});
  thumbsRef.current = thumbs;

  const releaseThumbs = useCallback(() => {
    for (const url of Object.values(thumbsRef.current)) URL.revokeObjectURL(url);
    setThumbs({});
  }, []);

  const cleanup = useCallback(() => {
    if (agent && jobId) {
      void stopBatch(agent, jobId).catch(() => undefined);
      void discardJob(agent, jobId);
    }
    releaseThumbs();
  }, [agent, jobId, releaseThumbs]);

  const close = useCallback(() => {
    cleanup();
    onClose();
  }, [cleanup, onClose]);

  const beginBatch = useCallback(
    async (agentUrl: string, existingJobId: string | null, opts: ScanBatchOptions) => {
      setError(null);
      setJobError(null);
      setPhase('scanning');
      try {
        if (existingJobId) {
          await scanMore(agentUrl, existingJobId, opts);
        } else {
          const id = await startScan(agentUrl, opts);
          setJobId(id);
        }
      } catch {
        setPhase('ready');
        setError('شروع اسکن ممکن نشد. اتصال اسکنر را بررسی کنید.');
      }
    },
    [],
  );

  // Probe for the agent, then list scanners. A single scanner starts scanning immediately.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setPhase('probing');
    setError(null);
    void (async () => {
      const agentUrl = await findAgent();
      if (cancelled) return;
      if (!agentUrl) {
        setPhase('no-agent');
        return;
      }
      setAgent(agentUrl);
      try {
        const found = await listScanners(agentUrl);
        if (cancelled) return;
        setDevices(found);
        setDeviceId(found[0]?.id ?? '');
        setPhase('ready');
        if (found.length === 1) {
          const opts: ScanBatchOptions = { deviceId: found[0]!.id, source, dpi, color };
          void beginBatch(agentUrl, null, opts);
        }
      } catch {
        if (!cancelled) {
          setPhase('no-agent');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // Options intentionally come from the state at open time; mid-dialog edits apply to the
    // next batch (the scanner is already running with the old ones).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // While a batch runs, poll the agent and pull in a thumbnail for each new page.
  useEffect(() => {
    if (!open || !agent || !jobId || phase !== 'scanning') return;
    let cancelled = false;
    const tick = async () => {
      try {
        const info = await jobInfo(agent, jobId);
        if (cancelled) return;
        setPageCount(info.pageCount);
        setJobError(info.error);
        if (info.state !== 'scanning') setPhase('ready');
        for (let index = 0; index < info.pageCount; index++) {
          if (thumbsRef.current[index]) continue;
          try {
            const response = await fetch(pageUrl(agent, jobId, index, true));
            if (!response.ok) continue;
            const blob = await response.blob();
            if (cancelled) return;
            const url = URL.createObjectURL(blob);
            setThumbs((current) => (current[index] ? current : { ...current, [index]: url }));
            setKept((current) => (current.includes(index) ? current : [...current, index]));
          } catch {
            // A page that is still being written is picked up on the next tick.
          }
        }
      } catch {
        if (!cancelled) {
          setPhase('ready');
          setError('ارتباط با برنامه اسکن قطع شد.');
        }
      }
    };
    void tick();
    const timer = setInterval(() => void tick(), 800);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [open, agent, jobId, phase]);

  // Leaving the dialog always releases the agent session and the object URLs.
  useEffect(() => {
    if (open) return;
    releaseThumbs();
    setJobId(null);
    setPageCount(0);
    setKept([]);
    setSaving(false);
  }, [open, releaseThumbs]);

  const save = async () => {
    if (!agent || !jobId || kept.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      const blob = await buildPdf(agent, jobId, kept);
      const stamp = new Date()
        .toISOString()
        .slice(0, 16)
        .replace(/[-:T]/g, '');
      onDone(new File([blob], `scan-${stamp}.pdf`, { type: 'application/pdf' }));
      close();
    } catch (caught) {
      const detail = caught instanceof Error && caught.message ? ` (${caught.message})` : '';
      setError(`ساخت فایل PDF ممکن نشد.${detail} جزئیات در agent.log برنامه اسکن ثبت شد.`);
      setSaving(false);
    }
  };

  const optionsRow = (
    <div className="grid gap-3 sm:grid-cols-3">
      <Select
        label="منبع کاغذ"
        value={source}
        onChange={(event) => setSource(event.target.value as ScanBatchOptions['source'])}
        disabled={phase === 'scanning'}
      >
        <option value="auto">خودکار</option>
        <option value="feeder">رولی (ADF)</option>
        <option value="flatbed">شیشه‌ای</option>
      </Select>
      <Select
        label="وضوح"
        value={String(dpi)}
        onChange={(event) => setDpi(Number(event.target.value))}
        disabled={phase === 'scanning'}
      >
        <option value="200">۲۰۰ dpi</option>
        <option value="300">۳۰۰ dpi</option>
        <option value="400">۴۰۰ dpi</option>
      </Select>
      <Select
        label="رنگ"
        value={color}
        onChange={(event) => setColor(event.target.value as ScanBatchOptions['color'])}
        disabled={phase === 'scanning'}
      >
        <option value="color">رنگی</option>
        <option value="gray">خاکستری</option>
        <option value="bw">سیاه و سفید</option>
      </Select>
    </div>
  );

  return (
    <Dialog
      open={open}
      onClose={close}
      title="اسکن از دستگاه"
      maxWidth="lg"
      footer={
        phase === 'ready' || phase === 'scanning' ? (
          <>
            <Button variant="ghost" onClick={close} disabled={saving}>
              انصراف
            </Button>
            {phase === 'scanning' ? (
              <Button variant="outline" onClick={() => agent && jobId && void stopBatch(agent, jobId)}>
                توقف اسکن
              </Button>
            ) : (
              devices.length > 0 && (
                <Button
                  variant="outline"
                  onClick={() =>
                    agent &&
                    void beginBatch(agent, jobId, { deviceId, source, dpi, color })
                  }
                >
                  {kept.length > 0 ? 'اسکن صفحات بیشتر' : 'شروع اسکن'}
                </Button>
              )
            )}
            <Button onClick={() => void save()} loading={saving} disabled={kept.length === 0 || phase === 'scanning'}>
              ذخیره در سند ({kept.length} صفحه)
            </Button>
          </>
        ) : undefined
      }
    >
      {phase === 'probing' && (
        <div className="flex flex-col items-center gap-3 py-10 text-sm text-paper-500">
          <Spinner />
          <p>در حال اتصال به برنامه اسکن روی این کامپیوتر…</p>
        </div>
      )}

      {phase === 'no-agent' && (
        <div className="space-y-4">
          <Alert severity="info">
            <p className="font-medium">برنامه اسکن روی این کامپیوتر اجرا نیست.</p>
            <p className="mt-1 text-sm opacity-90">
              برای اسکن از دستگاه، برنامه کوچک «DMS Scan Agent» باید روی همین کامپیوتر (ویندوز) نصب و اجرا
              باشد. اسکنر باید با کابل یا شبکه به همین کامپیوتر متصل باشد.
            </p>
          </Alert>
          <div className="flex flex-wrap items-center gap-2">
            <a className={buttonClasses({ variant: 'outline' })} href="/downloads/dms-scan-agent.zip" download>
              دانلود برنامه اسکن
            </a>
            <Button
              variant="ghost"
              onClick={() => {
                setPhase('probing');
                setDevices([]);
                // Re-run the probe effect by remounting state.
                void findAgent().then((agentUrl) => {
                  if (!agentUrl) {
                    setPhase('no-agent');
                    return;
                  }
                  setAgent(agentUrl);
                  void listScanners(agentUrl)
                    .then((found) => {
                      setDevices(found);
                      setDeviceId(found[0]?.id ?? '');
                      setPhase('ready');
                      if (found.length === 1) {
                        void beginBatch(agentUrl, null, {
                          deviceId: found[0]!.id,
                          source,
                          dpi,
                          color,
                        });
                      }
                    })
                    .catch(() => setPhase('no-agent'));
                });
              }}
            >
              تلاش دوباره
            </Button>
          </div>
          <p className="text-xs leading-5 text-paper-500">
            بعد از دانلود، فایل را از حالت فشرده خارج کنید و <b>install.bat</b> را یک بار اجرا کنید. برنامه نصب
            می‌شود و از این به بعد خودش با روشن شدن ویندوز اجرا می‌شود؛ نیازی به باز کردن دستی نیست.
          </p>
        </div>
      )}

      {(phase === 'ready' || phase === 'scanning') && (
        <div className="space-y-4">
          {devices.length === 0 ? (
            <Alert severity="warning">
              <p className="font-medium">اسکنری پیدا نشد.</p>
              <p className="mt-1 text-sm opacity-90">
                اسکنر را روشن و به همین کامپیوتر متصل کنید، سپس «بررسی دوباره» را بزنید.
              </p>
            </Alert>
          ) : (
            <Select
              label="اسکنر"
              value={deviceId}
              onChange={(event) => setDeviceId(event.target.value)}
              disabled={phase === 'scanning'}
            >
              {devices.map((device) => (
                <option key={device.id} value={device.id}>
                  {device.name}
                </option>
              ))}
            </Select>
          )}

          {optionsRow}

          {jobError && (
            <Alert severity="error">
              {jobError === 'no-scanner' ? 'اسکنری برای شروع پیدا نشد.' : `خطای اسکنر: ${jobError}`}
            </Alert>
          )}
          {error && <Alert severity="error">{error}</Alert>}

          {phase === 'scanning' && (
            <div className="flex items-center gap-2 text-sm text-ink-800">
              <Spinner className="size-4" />
              <p>
                در حال اسکن… {pageCount > 0 && <>({pageCount} صفحه تا الان) </>}
                {source === 'feeder'
                  ? 'برگه‌ها یکی‌یکی از رول اسکن می‌شوند؛ می‌توانید هر وقت خواستید توقف کنید.'
                  : ''}
              </p>
            </div>
          )}

          {kept.length > 0 && (
            <div>
              <p className="mb-2 text-sm font-medium text-ink-800">
                پیش‌نمایش صفحات ({kept.length} صفحه)
              </p>
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                {kept.map((index, position) => (
                  <figure
                    key={index}
                    className="group relative overflow-hidden rounded-xl border border-paper-200 bg-white shadow-[var(--shadow-surface)]"
                  >
                    {thumbs[index] ? (
                      <img
                        src={thumbs[index]}
                        alt={`صفحه ${position + 1}`}
                        className="aspect-[3/4] w-full cursor-zoom-in object-cover"
                        onClick={() => agent && jobId && window.open(pageUrl(agent, jobId, index), '_blank')}
                      />
                    ) : (
                      <div className="grid aspect-[3/4] w-full place-items-center">
                        <Spinner className="size-5" />
                      </div>
                    )}
                    <figcaption className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-ink-950/60 px-2 py-1 text-[11px] text-white">
                      <span>صفحه {position + 1}</span>
                      <button
                        type="button"
                        className="rounded px-1 font-medium hover:bg-white/20"
                        onClick={() => {
                          setKept((current) => current.filter((item) => item !== index));
                        }}
                        disabled={phase === 'scanning'}
                      >
                        حذف
                      </button>
                    </figcaption>
                  </figure>
                ))}
              </div>
            </div>
          )}

          {phase === 'ready' && kept.length === 0 && devices.length > 0 && (
            <p className="text-sm leading-6 text-paper-500">
              برگه‌ها را در اسکنر بگذارید و «شروع اسکن» را بزنید. برای اسکنرهای رولی، منبع کاغذ را «رولی
              (ADF)» انتخاب کنید تا همه برگه‌ها پشت سر هم اسکن شوند.
            </p>
          )}
        </div>
      )}
    </Dialog>
  );
}
