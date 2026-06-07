import { useState, useEffect, useRef } from 'react';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000';

// ── Section parser: splits "## HEADING\nContent" ─────────────────────────────
function parseSections(text) {
  const sections = [];
  const lines = text.split('\n');
  let current = null;
  for (const line of lines) {
    if (line.startsWith('## ')) {
      if (current) sections.push(current);
      current = { heading: line.slice(3).trim(), lines: [] };
    } else if (current) {
      current.lines.push(line);
    }
  }
  if (current) sections.push(current);
  return sections;
}

// ── Verdict extraction ────────────────────────────────────────────────────────
function extractVerdict(text) {
  const upper = text.toUpperCase();
  if (upper.includes('ABNORMAL')) return 'ABNORMAL';
  if (upper.includes('NORMAL'))   return 'NORMAL';
  return null;
}

// ── Inline markdown (bold / bullets / italic) ─────────────────────────────────
function MdLine({ text }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith('**') && p.endsWith('**')
          ? <strong key={i} style={{ color: '#e2e8f0', fontWeight: 700 }}>{p.slice(2, -2)}</strong>
          : p
      )}
    </>
  );
}

// ── Section icons & colors ────────────────────────────────────────────────────
const SECTION_META = {
  'OVERALL VERDICT':           { icon: '🎯', color: null   },   // dynamic
  'KEY FINDINGS':              { icon: '🔍', color: '#60a5fa' },
  'HEAD CIRCUMFERENCE ANALYSIS':{ icon: '📏', color: '#a78bfa' },
  'GESTATIONAL AGE ASSESSMENT':{ icon: '📅', color: '#34d399' },
  'CLINICAL INTERPRETATION':   { icon: '🧠', color: '#f59e0b' },
  'RECOMMENDATIONS':           { icon: '💊', color: '#22d3ee' },
  'DISCLAIMER':                { icon: '⚠️', color: '#64748b' },
};

// ── Blinking cursor ───────────────────────────────────────────────────────────
function Cursor() {
  return (
    <span style={{
      display: 'inline-block', width: '2px', height: '0.85em',
      background: '#a78bfa', marginLeft: '2px', verticalAlign: 'text-bottom',
      animation: 'blink 0.9s step-end infinite',
    }} />
  );
}

// ── Section card ──────────────────────────────────────────────────────────────
function SectionCard({ heading, lines, isStreaming, verdict }) {
  const meta = SECTION_META[heading] || { icon: '▸', color: '#64748b' };
  const isVerdict = heading === 'OVERALL VERDICT';
  const content   = lines.join('\n').trim();

  // Verdict gets special full-width treatment
  if (isVerdict) {
    const v = verdict || extractVerdict(content);
    const vColor = v === 'NORMAL' ? '#10b981' : v === 'ABNORMAL' ? '#ef4444' : '#f59e0b';
    const vBg    = v === 'NORMAL' ? 'rgba(16,185,129,0.08)' : v === 'ABNORMAL' ? 'rgba(239,68,68,0.08)' : 'rgba(245,158,11,0.08)';
    return (
      <div style={{
        padding: '1rem 1.25rem', borderRadius: '0.875rem',
        background: vBg, border: `1.5px solid ${vColor}40`,
        display: 'flex', alignItems: 'center', gap: '1rem',
        boxShadow: `0 0 24px ${vColor}18`,
      }}>
        <div style={{
          width: '3rem', height: '3rem', borderRadius: '50%', flexShrink: 0,
          background: `${vColor}18`, border: `2px solid ${vColor}50`,
          display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.4rem',
        }}>
          {v === 'NORMAL' ? '✅' : v === 'ABNORMAL' ? '🚨' : '⏳'}
        </div>
        <div style={{ flex: 1 }}>
          <p style={{ fontSize: '0.62rem', color: '#64748b', fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', margin: '0 0 0.25rem' }}>Overall Verdict</p>
          <p style={{ fontSize: '0.9rem', fontWeight: 800, color: vColor, margin: 0, lineHeight: 1.4, fontFamily: 'Space Grotesk' }}>
            <MdLine text={content || 'Analyzing…'} />
            {isStreaming && !content && <Cursor />}
          </p>
        </div>
        {v && (
          <span style={{
            padding: '0.3rem 0.875rem', borderRadius: '999px', flexShrink: 0,
            background: `${vColor}18`, border: `1px solid ${vColor}40`,
            fontSize: '0.75rem', fontWeight: 900, color: vColor, fontFamily: 'Space Grotesk',
            letterSpacing: '0.08em',
          }}>{v}</span>
        )}
      </div>
    );
  }

  return (
    <div style={{
      padding: '0.875rem 1.125rem', borderRadius: '0.75rem',
      background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)',
    }}>
      {/* Section heading */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
        <span style={{ fontSize: '0.875rem' }}>{meta.icon}</span>
        <p style={{
          fontSize: '0.62rem', fontWeight: 800, color: meta.color || '#94a3b8',
          letterSpacing: '0.1em', textTransform: 'uppercase', margin: 0, fontFamily: 'Space Grotesk',
        }}>{heading}</p>
        <div style={{ flex: 1, height: '1px', background: `${meta.color || '#334155'}30` }} />
      </div>
      {/* Content */}
      <div style={{ fontSize: '0.78rem', color: '#cbd5e1', lineHeight: 1.7, fontFamily: 'Space Grotesk' }}>
        {lines.map((line, i) => {
          const trimmed = line.trim();
          if (!trimmed) return <div key={i} style={{ height: '0.25rem' }} />;
          if (trimmed.startsWith('- ') || trimmed.startsWith('• ')) {
            return (
              <div key={i} style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.25rem' }}>
                <span style={{ color: meta.color || '#64748b', flexShrink: 0, marginTop: '0.1rem' }}>▸</span>
                <span><MdLine text={trimmed.slice(2)} /></span>
              </div>
            );
          }
          return (
            <p key={i} style={{ margin: '0 0 0.25rem' }}>
              <MdLine text={trimmed} />
              {isStreaming && i === lines.length - 1 && <Cursor />}
            </p>
          );
        })}
      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────
export default function ClinicalSummary({ result }) {
  const [rawText, setRawText]     = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError]         = useState(null);
  const [done, setDone]           = useState(false);
  const abortRef = useRef(null);
  const bottomRef = useRef(null);

  useEffect(() => {
    if (!result) return;
    generate();
    return () => abortRef.current?.abort();
  }, [result]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [rawText]);

  const generate = async () => {
    setRawText('');
    setStreaming(true);
    setError(null);
    setDone(false);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const resp = await fetch(`${API_BASE}/summary/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({ context: result }),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);

      const reader  = resp.body.getReader();
      const decoder = new TextDecoder();
      let accumulated = '';

      while (true) {
        const { done: readerDone, value } = await reader.read();
        if (readerDone) break;
        const chunk = decoder.decode(value, { stream: true });
        for (const line of chunk.split('\n').filter(l => l.trim())) {
          try {
            const data = JSON.parse(line);
            if (data.token) {
              accumulated += data.token;
              setRawText(accumulated);
            }
            if (data.done) { setDone(true); }
          } catch { /* skip malformed */ }
        }
      }
    } catch (err) {
      if (err.name !== 'AbortError') {
        setError('Could not generate summary. Please ensure Ollama is running.');
      }
    } finally {
      setStreaming(false);
    }
  };

  const sections = parseSections(rawText);
  const verdict  = sections.find(s => s.heading === 'OVERALL VERDICT')
    ? extractVerdict(sections.find(s => s.heading === 'OVERALL VERDICT').lines.join('\n'))
    : null;

  const verdictColor = verdict === 'NORMAL' ? '#10b981' : verdict === 'ABNORMAL' ? '#ef4444' : '#f59e0b';

  return (
    <>
      <style>{`@keyframes blink { 50% { opacity: 0; } } @keyframes rotate { to { transform: rotate(360deg); } }`}</style>

      <div style={{
        background: 'linear-gradient(145deg, rgba(8,4,20,0.98), rgba(14,8,38,0.97))',
        border: `1px solid ${verdict ? verdictColor + '30' : 'rgba(124,58,237,0.22)'}`,
        borderRadius: '1.25rem', overflow: 'hidden',
        boxShadow: verdict ? `0 8px 32px rgba(0,0,0,0.5), 0 0 0 1px ${verdictColor}10` : '0 8px 32px rgba(0,0,0,0.5)',
        transition: 'border-color 0.5s, box-shadow 0.5s',
      }}>

        {/* ── Header ── */}
        <div style={{
          padding: '1rem 1.25rem',
          borderBottom: '1px solid rgba(124,58,237,0.12)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div style={{
              width: '2.5rem', height: '2.5rem', borderRadius: '0.875rem', flexShrink: 0,
              background: 'linear-gradient(135deg,#7c3aed,#0891b2)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.1rem',
              boxShadow: '0 4px 14px rgba(124,58,237,0.35)',
            }}>📋</div>
            <div>
              <p style={{ fontSize: '0.875rem', fontWeight: 800, color: '#e2e8f0', fontFamily: 'Space Grotesk', margin: 0 }}>
                Clinical Summary
              </p>
              <p style={{ fontSize: '0.6rem', color: '#475569', margin: 0 }}>
                Auto-generated · Powered by Qwen 2.5
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem' }}>
            {streaming && (
              <span style={{ fontSize: '0.6rem', fontWeight: 800, padding: '0.2rem 0.6rem', borderRadius: '999px', background: 'rgba(124,58,237,0.15)', color: '#a78bfa', border: '1px solid rgba(124,58,237,0.3)', animation: 'blink 1.2s infinite' }}>
                GENERATING…
              </span>
            )}
            {done && verdict && (
              <span style={{
                fontSize: '0.6rem', fontWeight: 800, padding: '0.2rem 0.6rem',
                borderRadius: '999px', textTransform: 'uppercase', letterSpacing: '0.08em',
                background: `${verdictColor}15`, color: verdictColor, border: `1px solid ${verdictColor}35`,
              }}>{verdict}</span>
            )}
            {/* Regenerate */}
            {!streaming && done && (
              <button onClick={generate} title="Regenerate summary" style={{
                width: '2rem', height: '2rem', borderRadius: '0.5rem', flexShrink: 0,
                background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)',
                color: '#64748b', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.875rem',
                transition: 'all 0.2s',
              }}
              onMouseEnter={e => { e.currentTarget.style.color = '#a78bfa'; }}
              onMouseLeave={e => { e.currentTarget.style.color = '#64748b'; }}
              >↻</button>
            )}
          </div>
        </div>

        {/* ── Content ── */}
        <div style={{ padding: '1rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '0.625rem' }}>

          {/* Loading skeleton */}
          {streaming && sections.length === 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {[80, 60, 90, 50, 70].map((w, i) => (
                <div key={i} style={{
                  height: '0.75rem', borderRadius: '999px', width: `${w}%`,
                  background: 'rgba(255,255,255,0.06)',
                  animation: `blink 1.4s ${i * 0.15}s infinite`,
                }} />
              ))}
              <p style={{ fontSize: '0.72rem', color: '#475569', fontFamily: 'Space Grotesk', margin: '0.5rem 0 0', textAlign: 'center' }}>
                Qwen 2.5 is analyzing the scan…
              </p>
            </div>
          )}

          {/* Sections */}
          {sections.map((sec, i) => (
            <SectionCard
              key={i}
              heading={sec.heading}
              lines={sec.lines}
              isStreaming={streaming && i === sections.length - 1}
              verdict={verdict}
            />
          ))}

          {/* Error */}
          {error && (
            <div style={{ padding: '0.875rem', borderRadius: '0.75rem', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)', display: 'flex', gap: '0.625rem', alignItems: 'center' }}>
              <span>⚠️</span>
              <p style={{ fontSize: '0.75rem', color: '#fca5a5', margin: 0, fontFamily: 'Space Grotesk' }}>{error}</p>
              <button onClick={generate} style={{ marginLeft: 'auto', padding: '0.25rem 0.75rem', borderRadius: '0.5rem', background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.3)', color: '#fca5a5', cursor: 'pointer', fontSize: '0.7rem', fontFamily: 'Space Grotesk' }}>
                Retry
              </button>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Footer disclaimer strip */}
        {done && (
          <div style={{ padding: '0.5rem 1.25rem', borderTop: '1px solid rgba(255,255,255,0.05)', display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
            <span style={{ fontSize: '0.6rem', color: '#334155' }}>⚠️</span>
            <p style={{ fontSize: '0.6rem', color: '#334155', fontFamily: 'Space Grotesk', margin: 0 }}>
              AI-generated summary — for research & educational purposes only. Not a substitute for professional medical diagnosis.
            </p>
          </div>
        )}
      </div>
    </>
  );
}
