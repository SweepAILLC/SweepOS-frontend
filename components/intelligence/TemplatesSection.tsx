'use client';

import Link from 'next/link';
import { DEFAULT_EMAIL_HTML_TEMPLATE } from '@/lib/emailHtmlDefaultTemplate';
import {
  MAX_WRITING_SAMPLES,
  WRITING_SAMPLE_KIND_OPTIONS,
  isCampaignSampleKind,
  type SectionProps,
  type WritingSample,
  type WritingSampleKind,
  TEMPLATE_GROUPS,
  templateGroupOf,
} from './types';

export default function TemplatesSection({ profile, update }: SectionProps) {
  const addWritingSample = (kind: WritingSampleKind = 'email') => {
    const list = [...(profile.writing_samples || [])];
    if (list.length >= MAX_WRITING_SAMPLES) return;
    list.push({
      kind,
      title: '',
      body: '',
      html_template: '',
      // Default to plain text. HTML is always opt-in via the per-sample Format toggle.
      format: 'plain',
    });
    update('writing_samples', list);
  };

  const updateWritingSample = (idx: number, patch: Partial<WritingSample>) => {
    const list = [...(profile.writing_samples || [])];
    const cur = list[idx];
    if (!cur) return;
    list[idx] = { ...cur, ...patch };
    update('writing_samples', list);
  };

  const removeWritingSample = (idx: number) => {
    const list = (profile.writing_samples || []).filter((_, i) => i !== idx);
    update('writing_samples', list);
  };

  /** Back-fill `format` for existing samples (saved before the toggle existed). */
  const sampleFormat = (s: WritingSample): 'plain' | 'html' => {
    if (s.format === 'html' || s.format === 'plain') return s.format;
    if ((s.html_template || '').trim()) return 'html';
    return 'plain';
  };

  const renderCard = (sample: WritingSample, idx: number) => {
    const campaign = isCampaignSampleKind(sample.kind || '');
    const fmt = sampleFormat(sample);
    const kindOpt = WRITING_SAMPLE_KIND_OPTIONS.find((o) => o.value === sample.kind);
    return (
    <div
      key={idx}
      className={`rounded-lg border p-4 space-y-3 ${
        campaign
          ? 'border-primary-500/30 bg-primary-500/[0.06]'
          : 'border-teal-500/25 bg-teal-500/5'
      }`}
    >
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex-1 min-w-[16rem] space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-[11px] font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
              Type
            </label>
            <select
              value={sample.kind || 'email'}
              onChange={(e) =>
                updateWritingSample(idx, { kind: e.target.value as WritingSampleKind })
              }
              className="max-w-[min(100%,16rem)] px-2 py-1 glass-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              {WRITING_SAMPLE_KIND_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          {kindOpt?.description && (
            <p className="text-[11px] text-gray-500 dark:text-gray-400">{kindOpt.description}</p>
          )}
          <input
            type="text"
            value={sample.title || ''}
            onChange={(e) => updateWritingSample(idx, { title: e.target.value })}
            placeholder="Optional label (e.g. Post-payment welcome v2)"
            className="w-full px-3 py-1.5 glass-input rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
        </div>

        {/* Format toggle — Plain text / HTML template — always user-controlled. */}
        <div className="flex flex-col items-end gap-2">
          <span className="text-[11px] font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
            Format
          </span>
          <div
            role="tablist"
            aria-label="Sample format"
            className="inline-flex rounded-lg border border-gray-300 dark:border-white/10 overflow-hidden text-xs"
          >
            <button
              type="button"
              role="tab"
              aria-selected={fmt === 'plain'}
              onClick={() => updateWritingSample(idx, { format: 'plain' })}
              className={`px-3 py-1.5 font-medium transition-colors ${
                fmt === 'plain'
                  ? 'bg-teal-600 text-white'
                  : 'bg-transparent text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/5'
              }`}
            >
              Plain text
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={fmt === 'html'}
              onClick={() => updateWritingSample(idx, { format: 'html' })}
              className={`px-3 py-1.5 font-medium border-l border-gray-300 dark:border-white/10 transition-colors ${
                fmt === 'html'
                  ? 'bg-primary-600 text-white'
                  : 'bg-transparent text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/5'
              }`}
            >
              HTML template
            </button>
          </div>
          <button
            type="button"
            onClick={() => removeWritingSample(idx)}
            className="p-1 text-gray-400 hover:text-red-500 transition-colors"
            title="Remove sample"
            aria-label="Remove sample"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>

      {fmt === 'html' ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-medium text-gray-600 dark:text-gray-300">
              Branded HTML
            </label>
            <button
              type="button"
              onClick={() =>
                updateWritingSample(idx, { html_template: DEFAULT_EMAIL_HTML_TEMPLATE })
              }
              className="text-xs font-medium text-primary-600 dark:text-primary-400 hover:underline"
            >
              Load starter template
            </button>
          </div>
          <textarea
            value={sample.html_template || ''}
            onChange={(e) => updateWritingSample(idx, { html_template: e.target.value })}
            rows={12}
            placeholder="Paste branded HTML, or click “Load starter template”. Use {{BODY_HTML}} where the message body should appear."
            className="w-full px-3 py-2 glass-input rounded-md text-sm font-mono focus:outline-none focus:ring-2 focus:ring-primary-500"
          />
          <p className="text-[11px] text-gray-500 dark:text-gray-400">
            Tokens supported:{' '}
            <span className="font-mono">{"{{BODY_HTML}}"}</span>,{' '}
            <span className="font-mono">{"{{SUBJECT}}"}</span>,{' '}
            <span className="font-mono">{"{{SENDER_NAME}}"}</span>,{' '}
            <span className="font-mono">{"{{SENDER_EMAIL}}"}</span>.
          </p>
          <details className="text-xs text-gray-600 dark:text-gray-400">
            <summary className="cursor-pointer hover:text-gray-900 dark:hover:text-gray-200">
              Add a plain-text fallback (recommended)
            </summary>
            <textarea
              value={sample.body || ''}
              onChange={(e) => updateWritingSample(idx, { body: e.target.value })}
              rows={5}
              placeholder="Plain version used for inbox preview text and as a voice anchor for the AI."
              className="mt-2 w-full px-3 py-2 glass-input rounded-md text-sm font-mono focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </details>
        </div>
      ) : (
        <div>
          <label className="text-xs font-medium text-gray-600 dark:text-gray-300 mb-1 block">
            Plain text
          </label>
          <textarea
            value={sample.body || ''}
            onChange={(e) => updateWritingSample(idx, { body: e.target.value })}
            rows={8}
            placeholder={
              sample.kind === 'message'
                ? 'Paste a DM or text thread (you can redact names).'
                : 'Paste the full email or the main paragraphs (redact names if you prefer).'
            }
            className="w-full px-3 py-2 glass-input rounded-md text-sm font-mono focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
        </div>
      )}
    </div>
    );
  };

  const samples = profile.writing_samples || [];
  const atMax = samples.length >= MAX_WRITING_SAMPLES;
  const filled = samples.filter((s) => (s.body || '').trim() || (s.html_template || '').trim()).length;

  return (
    <>
      <div>
        <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Email templates</h3>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
          Real emails the AI learns your voice from, and the templates your{' '}
          <Link className="underline" href="/?tab=automations">Automations</Link> send. Each one can be
          plain text (the default) or branded HTML.
        </p>
        <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
          {filled} / {MAX_WRITING_SAMPLES} templates filled in
        </p>
      </div>

      {TEMPLATE_GROUPS.map((group) => {
        const items = samples
          .map((sample, idx) => ({ sample, idx }))
          .filter(({ sample }) => templateGroupOf(sample.kind) === group.id);
        return (
          <section key={group.id} className="space-y-3" aria-labelledby={`tpl-group-${group.id}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h4 id={`tpl-group-${group.id}`} className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                  {group.title}
                </h4>
                <p className="text-[11px] text-gray-500 dark:text-gray-400">{group.usedBy}</p>
              </div>
              <button
                type="button"
                onClick={() => addWritingSample(group.addKind)}
                disabled={atMax}
                className="inline-flex items-center gap-1 rounded-lg border border-teal-500/40 bg-teal-500/10 px-3 py-1.5 text-xs font-medium text-teal-800 dark:text-teal-200 hover:bg-teal-500/20 disabled:opacity-40"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
                Add
              </button>
            </div>
            {items.length === 0 ? (
              <p className="text-xs text-gray-400 dark:text-gray-500">{group.empty}</p>
            ) : (
              items.map(({ sample, idx }) => renderCard(sample, idx))
            )}
          </section>
        );
      })}
    </>
  );
}
