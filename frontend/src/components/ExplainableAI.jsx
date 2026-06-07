import { useState, useRef, useEffect } from 'react';

// ─── colour legend for the inferno colormap used by Grad-CAM ───────────────
const INFERNO_STOPS = [
  { pct: 0,   color: '#000004', label: 'Low' },
  { pct: 25,  color: '#3b0f70', label: '' },
  { pct: 50,  color: '#8c2981', label: 'Mid' },
  { pct: 75,  color: '#de4968', label: '' },
  { pct: 100, color: '#fcffa4', label: 'High' },
];

const GRADIENT = `linear-gradient(90deg, ${INFERNO_STOPS.map(s => `${s.color} ${s.pct}%`).join(', ')})`;

// ─── animated comparison slider ────────────────────────────────────────────
function CompSlider({ left, right, leftLabel = 'Original', rightLabel = 'Grad-CAM' }) {
  const [pct, setPct] = useState(50);
  const dragging = useRef(false);
  const container = useRef(null);

  const move = (clientX) => {
    if (!container.current) return;
    const rect = container.current.getBoundingClientRect();
    const raw = ((clientX - rect.left) / rect.width) * 100;
    setPct(Math.max(2, Math.min(98, raw)));
  };

  return (
    <div
      ref={container}
      style={{ position: 'relative', userSelect: 'none', cursor: 'col-resize', borderRadius: '0.75rem', overflow: 'hidden', aspectRatio: '1' }}
      onMouseDown={(e) => { dragging.current = true; move(e.clientX); }}
      onMouseMove={(e) => { if (dragging.current) move(e.clientX); }}
      onMouseUp={() => { dragging.current = false; }}
      onMouseLeave={() => { dragging.current = false; }}
      onTouchStart={(e) => { dragging.current = true; move(e.touches[0].clientX); }}
      onTouchMove={(e) => { if (dragging.current) move(e.touches[0].clientX); }}
      onTouchEnd={() => { dragging.current = false; }}
    >
      {/* Right image (full) */}
      <img src={right} alt={rightLabel} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', background: '#0a050f' }} />
      {/* Left image (clipped) */}
      <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', width: `${pct}%` }}>
        <img src={left} alt={leftLabel} style={{ position: 'absolute', inset: 0, width: `${100 / (pct / 100)}%`, maxWidth: 'none', height: '100%', objectFit: 'contain', background: '#0a050f' }} />
      </div>
      {/* Divider line */}
      <div style={{ position: 'absolute', top: 0, bottom: 0, left: `${pct}%`, width: '2px', background: 'rgba(255,255,255,0.85)', boxShadow: '0 0 8px rgba(255,255,255,0.5)', transform: 'translateX(-50%)' }} />
      {/* Handle */}
      <div style={{
        position: 'absolute', top: '50%', left: `${pct}%`,
        transform: 'translate(-50%,-50%)',
        width: '36px', height: '36px', borderRadius: '50%',
        background: 'white', boxShadow: '0 2px 12px rgba(0,0,0,0.5)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: '0.75rem', color: '#1e1b4b', fontWeight: 900,
      }}>
        ◀▶
      </div>
      {/* Labels */}
      <span style={{ position: 'absolute', bottom: '0.5rem', left: '0.75rem', fontSize: '0.6rem', fontWeight: 700, background: 'rgba(0,0,0,0.65)', color: 'white', padding: '0.2rem 0.5rem', borderRadius: '999px', letterSpacing: '0.05em' }}>{leftLabel}</span>
      <span style={{ position: 'absolute', bottom: '0.5rem', right: '0.75rem', fontSize: '0.6rem', fontWeight: 700, background: 'rgba(252,255,164,0.25)', color: '#fcffa4', padding: '0.2rem 0.5rem', borderRadius: '999px', border: '1px solid rgba(252,255,164,0.4)', letterSpacing: '0.05em' }}>{rightLabel}</span>
    </div>
  );
}

// ─── Attention hot-spots legend ─────────────────────────────────────────────
function AttentionLegend() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
      <p style={{ fontSize: '0.6rem', textTransform: 'uppercase', letterSpacing: '0.12em', color: '#64748b', fontWeight: 700 }}>Attention Scale (Inferno)</p>
      <div style={{ height: '10px', borderRadius: '999px', background: GRADIENT, boxShadow: '0 0 12px rgba(222,73,104,0.35)' }} />
      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
        {INFERNO_STOPS.filter(s => s.label).map(s => (
          <span key={s.pct} style={{ fontSize: '0.55rem', color: '#64748b', fontFamily: 'Space Grotesk' }}>{s.label}</span>
        ))}
      </div>
    </div>
  );
}

// ─── Annotation bullet ──────────────────────────────────────────────────────
function Bullet({ color, text }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem' }}>
      <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: color, flexShrink: 0, marginTop: '0.25rem', boxShadow: `0 0 6px ${color}99` }} />
      <span style={{ fontSize: '0.7rem', color: '#94a3b8', fontFamily: 'Space Grotesk', lineHeight: 1.5 }}>{text}</span>
    </div>
  );
}

// ─── Tab button ─────────────────────────────────────────────────────────────
function Tab({ active, onClick, icon, label }) {
  return (
    <button
      onClick={onClick}
      style={{
        flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.375rem',
        padding: '0.5rem 0.75rem', fontSize: '0.7rem', fontWeight: 700, border: 'none', cursor: 'pointer',
        transition: 'all 0.2s', fontFamily: 'Space Grotesk', borderRadius: '0.625rem',
        background: active ? 'linear-gradient(135deg,#7c3aed,#2563eb)' : 'transparent',
        color: active ? 'white' : '#64748b',
        boxShadow: active ? '0 4px 14px rgba(124,58,237,0.35)' : 'none',
      }}
    >
      <span style={{ fontSize: '0.875rem' }}>{icon}</span>
      {label}
    </button>
  );
}

// ────────────────────────────────────────────────────────────────────────────
export default function ExplainableAI({ result }) {
  const [tab, setTab] = useState('gradcam');
  const [expanded, setExpanded] = useState(true);

  if (!result) return null;

  const { detected_structures, class_scores, confidence } = result;
  const hasStructures = detected_structures.length > 0;
  const gradcamSrc  = result.gradcam  ? `data:image/png;base64,${result.gradcam}`  : null;
  const originalSrc = result.overlay  ? `data:image/png;base64,${result.overlay}`  : null;

  return (
    <div style={{
      background: 'linear-gradient(145deg, rgba(10,5,25,0.97), rgba(15,10,40,0.95))',
      border: '1px solid rgba(124,58,237,0.25)',
      borderRadius: '1.25rem',
      overflow: 'hidden',
      boxShadow: '0 8px 32px rgba(0,0,0,0.4), 0 0 0 1px rgba(124,58,237,0.08)',
    }} className="animate-slide-up">

      {/* ── Header (collapsible) ── */}
      <button
        onClick={() => setExpanded(v => !v)}
        id="explainable-ai-toggle"
        style={{
          width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '1.125rem 1.25rem', background: 'transparent', border: 'none', cursor: 'pointer',
          transition: 'background 0.2s',
        }}
        className="hover:bg-violet-500/5"
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          {/* Icon */}
          <div style={{
            width: '2.5rem', height: '2.5rem', borderRadius: '0.875rem', flexShrink: 0,
            background: 'linear-gradient(135deg,rgba(124,58,237,0.35),rgba(45,139,255,0.25))',
            border: '1px solid rgba(124,58,237,0.35)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <svg viewBox="0 0 24 24" fill="none" stroke="#a78bfa" strokeWidth="1.8"
              strokeLinecap="round" strokeLinejoin="round" style={{ width: '1.1rem', height: '1.1rem' }}>
              <path d="M12 2a10 10 0 100 20 10 10 0 000-20z" />
              <path d="M12 8v4l3 3" />
            </svg>
          </div>
          <div style={{ textAlign: 'left' }}>
            <h3 style={{ fontSize: '0.875rem', fontWeight: 800, color: '#e2e8f0', fontFamily: 'Space Grotesk', margin: 0 }}>
              Explainable AI
            </h3>
            <p style={{ fontSize: '0.65rem', color: '#475569', margin: 0 }}>
              Grad-CAM · Attention Maps · Clinical Insights
            </p>
          </div>
        </div>
        {/* Badge + chevron */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <span style={{
            fontSize: '0.6rem', fontWeight: 800, padding: '0.2rem 0.625rem',
            borderRadius: '999px', background: 'rgba(124,58,237,0.15)',
            color: '#a78bfa', border: '1px solid rgba(124,58,237,0.3)',
            textTransform: 'uppercase', letterSpacing: '0.06em',
          }}>Grad-CAM</span>
          <div style={{ transform: expanded ? 'rotate(180deg)' : 'rotate(0)', transition: 'transform 0.3s', color: '#64748b' }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </div>
        </div>
      </button>

      {expanded && (
        <div style={{ padding: '0 1.25rem 1.25rem' }}>

          {/* ── Tab bar ── */}
          <div style={{
            display: 'flex', gap: '0.375rem', padding: '0.375rem',
            background: 'rgba(255,255,255,0.03)', borderRadius: '0.875rem',
            border: '1px solid rgba(255,255,255,0.06)', marginBottom: '1.25rem',
          }}>
            <Tab active={tab === 'gradcam'}   onClick={() => setTab('gradcam')}   icon="🔥" label="Grad-CAM" />
            <Tab active={tab === 'insights'}  onClick={() => setTab('insights')}  icon="🧬" label="Insights" />
            <Tab active={tab === 'about'}     onClick={() => setTab('about')}     icon="📖" label="How It Works" />
          </div>

          {/* ── TAB: Grad-CAM Visualization ── */}
          {tab === 'gradcam' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>

              {/* Status banner */}
              <div style={{
                display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.75rem 1rem',
                borderRadius: '0.875rem',
                background: hasStructures ? 'rgba(16,185,129,0.08)' : 'rgba(245,158,11,0.08)',
                border: `1px solid ${hasStructures ? 'rgba(16,185,129,0.2)' : 'rgba(245,158,11,0.2)'}`,
              }}>
                <span style={{ fontSize: '1.25rem' }}>{hasStructures ? '✅' : '⚠️'}</span>
                <div>
                  <p style={{
                    fontSize: '0.75rem', fontWeight: 700, fontFamily: 'Space Grotesk', margin: 0,
                    color: hasStructures ? '#34d399' : '#fbbf24',
                  }}>
                    {hasStructures
                      ? `Head detected — confidence ${(confidence * 100).toFixed(1)}%`
                      : 'No structures detected'}
                  </p>
                  <p style={{ fontSize: '0.65rem', color: '#475569', margin: 0 }}>
                    Brighter regions = stronger model attention for Head class
                  </p>
                </div>
              </div>

              {/* Comparison slider */}
              {gradcamSrc && originalSrc ? (
                <div>
                  <p style={{ fontSize: '0.6rem', textTransform: 'uppercase', letterSpacing: '0.1em', color: '#475569', fontWeight: 700, marginBottom: '0.5rem' }}>
                    Drag to compare ← Original vs Grad-CAM →
                  </p>
                  <CompSlider left={originalSrc} right={gradcamSrc} leftLabel="Overlay" rightLabel="Grad-CAM" />
                </div>
              ) : (
                <div style={{ aspectRatio: '1', borderRadius: '0.75rem', background: 'rgba(255,255,255,0.03)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <p style={{ color: '#475569', fontSize: '0.75rem' }}>Grad-CAM not available</p>
                </div>
              )}

              {/* Side-by-side thumbnails */}
              {gradcamSrc && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.625rem' }}>
                  {[
                    { src: originalSrc,  label: 'Segmentation Overlay', accent: '#ef4444' },
                    { src: gradcamSrc,   label: 'Grad-CAM Heatmap',     accent: '#fcffa4' },
                  ].map(item => (
                    <div key={item.label} style={{
                      borderRadius: '0.75rem', overflow: 'hidden',
                      border: `1px solid ${item.accent}30`,
                      background: '#0a050f',
                    }}>
                      <img src={item.src} alt={item.label} style={{ width: '100%', aspectRatio: '1', objectFit: 'contain', display: 'block' }} />
                      <div style={{ padding: '0.4rem 0.6rem', borderTop: `1px solid ${item.accent}20` }}>
                        <p style={{ fontSize: '0.6rem', fontWeight: 700, color: item.accent, fontFamily: 'Space Grotesk', margin: 0, letterSpacing: '0.04em' }}>{item.label}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Colorscale legend */}
              <div style={{ padding: '0.875rem 1rem', borderRadius: '0.875rem', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
                <AttentionLegend />
              </div>

              {/* Annotation bullets */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <Bullet color="#fcffa4" text="Yellow/white — peak gradient attention; the model is most confident here." />
                <Bullet color="#de4968" text="Pink/red — high activation zones contributing to Head detection." />
                <Bullet color="#3b0f70" text="Dark purple — low attention regions (background / noise)." />
              </div>
            </div>
          )}

          {/* ── TAB: Clinical Insights ── */}
          {tab === 'insights' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>

              {/* Structure cards */}
              {hasStructures ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {detected_structures.map(struct => {
                    const score = class_scores[struct] || 0;
                    return (
                      <div key={struct} style={{
                        padding: '1rem', borderRadius: '0.875rem',
                        background: 'rgba(239,68,68,0.07)',
                        border: '1px solid rgba(239,68,68,0.2)',
                        transition: 'transform 0.2s',
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.625rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <span style={{ fontSize: '1.25rem' }}>🧠</span>
                            <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#e2e8f0', fontFamily: 'Space Grotesk' }}>{struct}</span>
                            <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#ef4444', boxShadow: '0 0 6px #ef4444' }} />
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            {score > 0.85 && <span style={{ fontSize: '0.6rem', fontWeight: 800, color: '#34d399', background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.3)', padding: '0.15rem 0.5rem', borderRadius: '999px' }}>HIGH</span>}
                            <span style={{ fontSize: '0.875rem', fontWeight: 900, fontFamily: 'JetBrains Mono, monospace', color: '#ef4444' }}>{(score * 100).toFixed(1)}%</span>
                          </div>
                        </div>
                        {/* Score bar */}
                        <div style={{ height: '4px', borderRadius: '999px', background: 'rgba(255,255,255,0.07)', overflow: 'hidden', marginBottom: '0.625rem' }}>
                          <div style={{ height: '100%', borderRadius: '999px', width: `${score * 100}%`, background: 'linear-gradient(90deg,#ef4444,#f87171)', transition: 'width 0.8s ease' }} />
                        </div>
                        <p style={{ fontSize: '0.7rem', color: '#94a3b8', fontFamily: 'Space Grotesk', margin: 0, lineHeight: 1.5 }}>
                          Primary fetal head circumference — the main tissue region of the developing cranium. The model identified this region with high specificity using nested U-Net++ skip connections.
                        </p>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div style={{ padding: '1.5rem', textAlign: 'center', borderRadius: '0.875rem', background: 'rgba(245,158,11,0.05)', border: '1px solid rgba(245,158,11,0.15)' }}>
                  <p style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>⚠️</p>
                  <p style={{ fontSize: '0.8rem', color: '#fbbf24', fontWeight: 700, fontFamily: 'Space Grotesk' }}>No structures detected</p>
                  <p style={{ fontSize: '0.7rem', color: '#64748b', marginTop: '0.25rem' }}>Try uploading a clearer fetal brain axial scan</p>
                </div>
              )}

              {/* Model stats row */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.5rem' }}>
                {[
                  { label: 'Model', value: 'U-Net++', color: '#a78bfa' },
                  { label: 'Classes', value: '2', color: '#60a5fa' },
                  { label: 'XAI Layer', value: 'conv4_0', color: '#34d399' },
                ].map(s => (
                  <div key={s.label} style={{ padding: '0.625rem 0.75rem', borderRadius: '0.75rem', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)', textAlign: 'center' }}>
                    <p style={{ fontSize: '0.55rem', color: '#475569', textTransform: 'uppercase', letterSpacing: '0.1em', fontWeight: 700, margin: '0 0 0.2rem' }}>{s.label}</p>
                    <p style={{ fontSize: '0.75rem', fontWeight: 800, color: s.color, fontFamily: 'JetBrains Mono, monospace', margin: 0 }}>{s.value}</p>
                  </div>
                ))}
              </div>

              {/* Disclaimer */}
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem', padding: '0.75rem', borderRadius: '0.75rem', background: 'rgba(245,158,11,0.05)', border: '1px solid rgba(245,158,11,0.12)' }}>
                <span style={{ fontSize: '0.875rem', flexShrink: 0 }}>⚠️</span>
                <p style={{ fontSize: '0.65rem', color: '#64748b', fontFamily: 'Space Grotesk', lineHeight: 1.5, margin: 0 }}>
                  For research and educational use only. Clinical decisions must be made by qualified medical professionals. Not FDA-approved for diagnostic use.
                </p>
              </div>
            </div>
          )}

          {/* ── TAB: How It Works ── */}
          {tab === 'about' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}>

              {/* Method card */}
              <div style={{ padding: '1rem', borderRadius: '0.875rem', background: 'rgba(124,58,237,0.07)', border: '1px solid rgba(124,58,237,0.2)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.625rem' }}>
                  <span style={{ fontSize: '1rem' }}>🔥</span>
                  <p style={{ fontSize: '0.75rem', fontWeight: 800, color: '#a78bfa', fontFamily: 'Space Grotesk', margin: 0 }}>Gradient-weighted Class Activation Mapping</p>
                </div>
                <p style={{ fontSize: '0.7rem', color: '#94a3b8', fontFamily: 'Space Grotesk', lineHeight: 1.6, margin: 0 }}>
                  Grad-CAM uses the gradients of the target class (Head) flowing into the final encoder layer
                  to produce a coarse localisation map highlighting important regions for the model's prediction.
                </p>
              </div>

              {/* Steps */}
              {[
                { n: '1', title: 'Forward Pass',    desc: 'Input ultrasound runs through U-Net++ encoder. Activations at the conv4_0 bottleneck layer are captured via a hook.',          color: '#60a5fa' },
                { n: '2', title: 'Target Score',    desc: 'The sum of Head-class logits across all spatial positions is used as the gradient target — no need for a label.',           color: '#a78bfa' },
                { n: '3', title: 'Backpropagation', desc: 'Gradients flow back to the bottleneck layer. Each feature-map channel is weighted by its global-average-pooled gradient.',    color: '#f472b6' },
                { n: '4', title: 'CAM Generation',  desc: 'A ReLU is applied, the map is upsampled to input resolution, colourised with the Inferno palette, and blended 55/45 over the original image.', color: '#34d399' },
              ].map(step => (
                <div key={step.n} style={{ display: 'flex', gap: '0.875rem', alignItems: 'flex-start' }}>
                  <div style={{
                    width: '1.75rem', height: '1.75rem', borderRadius: '0.5rem', flexShrink: 0,
                    background: `${step.color}18`, border: `1px solid ${step.color}40`,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '0.7rem', fontWeight: 900, color: step.color, fontFamily: 'JetBrains Mono, monospace',
                  }}>{step.n}</div>
                  <div>
                    <p style={{ fontSize: '0.75rem', fontWeight: 700, color: '#e2e8f0', fontFamily: 'Space Grotesk', margin: '0 0 0.2rem' }}>{step.title}</p>
                    <p style={{ fontSize: '0.67rem', color: '#64748b', fontFamily: 'Space Grotesk', lineHeight: 1.5, margin: 0 }}>{step.desc}</p>
                  </div>
                </div>
              ))}

              {/* Reference */}
              <div style={{ padding: '0.75rem', borderRadius: '0.75rem', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
                <p style={{ fontSize: '0.6rem', color: '#64748b', fontFamily: 'Space Grotesk', margin: 0, lineHeight: 1.5, fontStyle: 'italic' }}>
                  📚 Reference: Selvaraju et al., "Grad-CAM: Visual Explanations from Deep Networks via Gradient-based Localization", ICCV 2017.
                  Adapted for segmentation by targeting the bottleneck encoder output of U-Net++.
                </p>
              </div>
            </div>
          )}

        </div>
      )}
    </div>
  );
}
