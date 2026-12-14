/**
 * Client for the DMS Scan Agent — a tiny program the user runs on their own Windows PC.
 * The browser cannot reach scanner drivers (WIA/TWAIN), so it talks to the agent on
 * 127.0.0.1 instead. If the agent is not running (or too old), scanning from a device is
 * unavailable and the dialog offers the download.
 */

const AGENT_PORT = 18773;
const PROBE_TIMEOUT_MS = 1500;
// Agents older than this must be reinstalled: they predate the hardened installer and
// the network-scanner fixes, and silently misbehave in confusing ways.
const MIN_AGENT_VERSION = 2;

export interface ScannerDevice {
  id: string;
  name: string;
  driver: string;
}

export interface ScanJobInfo {
  id: string;
  state: 'scanning' | 'idle' | 'error' | 'canceled';
  error: string | null;
  pageCount: number;
}

export interface ScanBatchOptions {
  deviceId?: string;
  /** auto = driver default, feeder = رولی/ADF, flatbed = شیشه‌ای */
  source: 'auto' | 'feeder' | 'flatbed';
  dpi: number;
  color: 'color' | 'gray' | 'bw';
}

let remembered: string | null = null;

/** Returns the agent version if it answers, otherwise null. */
async function ping(url: string): Promise<number | null> {
  try {
    const response = await fetch(`${url}/ping`, { signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });
    if (!response.ok) return null;
    const body = (await response.json()) as { version?: number };
    return body.version ?? 1;
  } catch {
    return null;
  }
}

/** The agent URL if a sufficiently new agent answers, otherwise null. */
export async function findAgent(): Promise<string | null> {
  const rememberedVersion = remembered ? await ping(remembered) : null;
  if (remembered && rememberedVersion !== null && rememberedVersion >= MIN_AGENT_VERSION) return remembered;
  remembered = null;
  const url = `http://127.0.0.1:${AGENT_PORT}`;
  const version = await ping(url);
  if (version !== null && version >= MIN_AGENT_VERSION) {
    remembered = url;
    return url;
  }
  return null;
}

export async function listScanners(agent: string): Promise<ScannerDevice[]> {
  const response = await fetch(`${agent}/scanners`);
  if (!response.ok) throw new Error(`scanners: ${response.status}`);
  return (await response.json()) as ScannerDevice[];
}

async function post(agent: string, path: string, body: unknown): Promise<Response> {
  const response = await fetch(`${agent}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    // The agent returns { error } — surface it so scan/PDF failures are diagnosable.
    let detail = '';
    try {
      const body = (await response.json()) as { error?: string };
      if (body.error) detail = body.error;
    } catch {
      // Non-JSON error body; the status code is enough.
    }
    throw new Error(detail || `scan: ${response.status}`);
  }
  return response;
}

/** Starts a new scan session. Returns the job id; poll jobInfo for progress. */
export async function startScan(agent: string, options: ScanBatchOptions): Promise<string> {
  const response = await post(agent, '/scan', options);
  const body = (await response.json()) as { jobId: string };
  return body.jobId;
}

/** Scans another batch (e.g. the next stack of sheets) into the same session. */
export async function scanMore(agent: string, jobId: string, options: ScanBatchOptions): Promise<void> {
  await post(agent, `/jobs/${jobId}/scan`, options);
}

/** Stops the running batch; pages scanned so far are kept. */
export async function stopBatch(agent: string, jobId: string): Promise<void> {
  await post(agent, `/jobs/${jobId}/stop`, {});
}

export async function jobInfo(agent: string, jobId: string): Promise<ScanJobInfo> {
  const response = await fetch(`${agent}/jobs/${jobId}`);
  if (!response.ok) throw new Error(`job: ${response.status}`);
  return (await response.json()) as ScanJobInfo;
}

export function pageUrl(agent: string, jobId: string, index: number, thumb = false): string {
  return `${agent}/jobs/${jobId}/pages/${index}${thumb ? '?thumb=true' : ''}`;
}

/** Assembles the kept pages (in the given order) into one PDF. */
export async function buildPdf(agent: string, jobId: string, pages: number[]): Promise<Blob> {
  const response = await post(agent, `/jobs/${jobId}/pdf`, { pages });
  return response.blob();
}

/** Discards the session on the agent. Call when the dialog closes without saving. */
export async function discardJob(agent: string, jobId: string): Promise<void> {
  try {
    await fetch(`${agent}/jobs/${jobId}`, { method: 'DELETE' });
  } catch {
    // The agent may already be gone; nothing to clean up then.
  }
}
