'use client';

import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import { apiClient, type IntelligenceDocSection, type IntelligenceDocument } from '@/lib/api';
import { formatApiError } from '@/lib/apiError';

const MAX_DOCS = 5;
const MAX_BYTES = 10 * 1024 * 1024;
const ACCEPT = '.pdf,.docx,.txt,.md';
const POLL_MS = 3000;
const POLL_FAST_COUNT = 40; // about 2 minutes at POLL_MS, then slow down instead of stopping
const POLL_SLOW_MS = 15000;

function fmtSize(n: number) {
  return n >= 1024 * 1024 ? `${(n / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

/**
 * Drop files into an Intelligence section for extra context. Each file is read once, summarised
 * in the background, and only that summary (never the whole file) goes into AI prompts.
 */
export default function DocumentDropZone({ section, hint }: { section: IntelligenceDocSection; hint?: string }) {
  const [docs, setDocs] = useState<IntelligenceDocument[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Each in-progress upload gets its own id, so two files with the same name stay separate.
  const [uploading, setUploading] = useState<{ id: number; name: string }[]>([]);
  const uploadSeq = useRef(0);
  const [over, setOver] = useState(false);
  const [openBrief, setOpenBrief] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const polls = useRef(0);

  const load = useCallback(async () => {
    try {
      setDocs(await apiClient.listIntelligenceDocuments(section));
    } catch (err) {
      setError(formatApiError(err, 'Could not load documents.'));
      setDocs([]);
    }
  }, [section]);

  useEffect(() => {
    setDocs(null);
    setError(null);
    polls.current = 0;
    void load();
  }, [load]);

  // While a summary is being written, check back every few seconds, then every 15 s for slow files.
  const processing = (docs || []).some((d) => d.status === 'processing');
  useEffect(() => {
    if (!processing) return;
    const t = setTimeout(() => {
      polls.current += 1;
      void load();
    }, polls.current < POLL_FAST_COUNT ? POLL_MS : POLL_SLOW_MS);
    return () => clearTimeout(t);
  }, [processing, docs, load]);

  const count = (docs?.length || 0) + uploading.length;
  const full = count >= MAX_DOCS;

  const upload = async (files: File[]) => {
    setError(null);
    const room = MAX_DOCS - count;
    if (room <= 0) {
      setError(`A section holds up to ${MAX_DOCS} documents. Remove one first.`);
      return;
    }
    const picked = files.slice(0, room);
    if (files.length > room) setError(`Only ${room} more document${room === 1 ? '' : 's'} fit in this section.`);
    for (const f of picked) {
      if (f.size > MAX_BYTES) {
        setError(`${f.name} is over 10 MB.`);
        continue;
      }
      const uid = ++uploadSeq.current;
      setUploading((u) => [...u, { id: uid, name: f.name }]);
      try {
        const doc = await apiClient.uploadIntelligenceDocument(section, f);
        setDocs((d) => [...(d || []), doc]);
        polls.current = 0;
      } catch (err) {
        setError(`${f.name}: ${formatApiError(err, 'Upload failed.')}`);
      } finally {
        setUploading((u) => u.filter((x) => x.id !== uid));
      }
    }
  };

  const remove = async (doc: IntelligenceDocument) => {
    setError(null);
    const prev = docs;
    setDocs((d) => (d || []).filter((x) => x.id !== doc.id));
    try {
      await apiClient.deleteIntelligenceDocument(doc.id);
    } catch (err) {
      setDocs(prev);
      setError(formatApiError(err, 'Could not remove that document.'));
    }
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setOver(false);
    if (full) return;
    void upload(Array.from(e.dataTransfer.files || []));
  };

  return (
    <div className="space-y-2" data-testid={`doc-drop-${section}`}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-medium text-gray-700 dark:text-gray-300">Documents</p>
        <p className="text-[11px] text-gray-400 dark:text-gray-500">
          {docs ? `${docs.length}/${MAX_DOCS}` : ''} · PDF, Word, TXT or MD up to 10 MB
        </p>
      </div>

      <div
        role="button"
        tabIndex={full ? -1 : 0}
        aria-disabled={full}
        onClick={() => !full && inputRef.current?.click()}
        onKeyDown={(e) => {
          if (!full && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!full) setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        className={`rounded-lg border border-dashed px-4 py-3 text-xs transition-colors ${
          full
            ? 'border-gray-200 dark:border-white/10 text-gray-400 cursor-not-allowed'
            : over
              ? 'border-primary-500 bg-primary-500/10 text-primary-800 dark:text-primary-200 cursor-copy'
              : 'border-gray-300 dark:border-white/15 text-gray-500 dark:text-gray-400 hover:border-primary-400 cursor-pointer'
        }`}
      >
        {full
          ? 'This section is full. Remove a document to add another.'
          : hint || 'Drop files here or click to choose. The AI reads a short summary of each, never the whole file.'}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          e.target.value = '';
          void upload(files);
        }}
      />

      {error ? (
        <p className="text-xs text-red-600 dark:text-red-400" role="alert">
          {error}
        </p>
      ) : null}

      {docs == null ? null : docs.length + uploading.length > 0 ? (
        <ul className="divide-y divide-gray-100 dark:divide-white/5 rounded-lg border border-gray-200 dark:border-white/10">
          {docs.map((d) => (
            <li key={d.id} className="px-3 py-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="flex-1 min-w-0 truncate font-medium text-gray-800 dark:text-gray-200" title={d.filename}>
                  {d.filename}
                </span>
                <span className="text-gray-400 tabular-nums">{fmtSize(d.size_bytes)}</span>
                {d.status === 'processing' ? (
                  <span className="text-amber-600 dark:text-amber-400">Summarising…</span>
                ) : d.status === 'failed' ? (
                  <span className="text-red-600 dark:text-red-400" title={d.error || undefined}>
                    Failed
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setOpenBrief(openBrief === d.id ? null : d.id)}
                    aria-expanded={openBrief === d.id}
                    className="text-emerald-700 dark:text-emerald-300 hover:underline"
                  >
                    {openBrief === d.id ? 'Hide summary' : 'Summary'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void remove(d)}
                  className="text-gray-400 hover:text-red-600 dark:hover:text-red-400"
                  aria-label={`Remove ${d.filename}`}
                >
                  ×
                </button>
              </div>
              {openBrief === d.id && d.brief ? (
                <p className="mt-1.5 whitespace-pre-line rounded bg-gray-50 dark:bg-white/5 px-2 py-1.5 text-gray-600 dark:text-gray-300">
                  {d.brief}
                </p>
              ) : null}
            </li>
          ))}
          {uploading.map(({ id, name }) => (
            <li key={`up-${id}`} className="flex items-center gap-2 px-3 py-2 text-xs text-gray-500">
              <span className="flex-1 truncate">{name}</span>
              <span>Uploading…</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
