"""
generate_hc_chart.py
────────────────────
Generates a Head Circumference (HC) normogram chart based on the
Hadlock et al. / ISUOG biometry reference values and overlays the
measured scan value.

Usage:
    python generate_hc_chart.py                  # uses example values
    python generate_hc_chart.py 169.8 15         # hc_mm ga_weeks
    python generate_hc_chart.py 169.8 15 output.png

Output: hc_normogram.png  (or specified path)
"""

import sys
import math
import numpy as np
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import matplotlib.patches as mpatches
from matplotlib.patches import FancyArrowPatch
from datetime import datetime

# ── Hadlock / ISUOG reference data (±2 SD in mm) ─────────────────────────────
HC_NORMAL_RANGES = {
    12: (62,  88),
    13: (76, 104),
    14: (90, 120),
    15: (104, 136),
    16: (118, 152),
    17: (132, 168),
    18: (146, 184),
    19: (160, 200),
    20: (174, 216),
    21: (188, 232),
    22: (202, 248),
    23: (216, 264),
    24: (228, 278),
    25: (240, 292),
    26: (252, 306),
    27: (264, 318),
    28: (274, 330),
    29: (284, 342),
    30: (294, 354),
    31: (302, 364),
    32: (310, 374),
    33: (318, 384),
    34: (324, 392),
    35: (330, 400),
    36: (336, 406),
    37: (340, 412),
    38: (344, 418),
    39: (348, 422),
    40: (350, 426),
}

def compute_error_metrics(hc_mm: float, ga_weeks: int) -> dict:
    """Compute deviation metrics from the normal range mid-point."""
    lo, hi   = HC_NORMAL_RANGES.get(ga_weeks, (None, None))
    if lo is None:
        return {}
    mid   = (lo + hi) / 2.0
    sd    = (hi - lo) / 4.0        # ±2 SD → SD = range/4
    z     = (hc_mm - mid) / sd
    mae   = abs(hc_mm - mid)
    pct_dev = (hc_mm - mid) / mid * 100
    within_1sd = abs(z) <= 1.0
    within_2sd = abs(z) <= 2.0
    return {
        'mid_mm': round(mid, 1),
        'sd': round(sd, 1),
        'z_score': round(z, 2),
        'mae_mm': round(mae, 1),
        'pct_deviation': round(pct_dev, 2),
        'within_1sd': within_1sd,
        'within_2sd': within_2sd,
    }


def generate_chart(hc_mm: float, ga_weeks: int, output_path: str = 'hc_normogram.png'):
    """Generate and save the HC normogram chart."""

    weeks  = sorted(HC_NORMAL_RANGES.keys())
    lo_arr = np.array([HC_NORMAL_RANGES[w][0] for w in weeks])
    hi_arr = np.array([HC_NORMAL_RANGES[w][1] for w in weeks])
    mid_arr = (lo_arr + hi_arr) / 2.0
    sd_arr  = (hi_arr - lo_arr) / 4.0   # 1 SD

    metrics = compute_error_metrics(hc_mm, ga_weeks)

    # ── Figure setup ────────────────────────────────────────────────────────
    fig, ax = plt.subplots(figsize=(13, 7))
    fig.patch.set_facecolor('#0a050f')
    ax.set_facecolor('#0d0820')

    # ── Shaded bands ─────────────────────────────────────────────────────────
    # ±2 SD (normal range)
    ax.fill_between(weeks, lo_arr, hi_arr,
                    color='#10b981', alpha=0.12, label='Normal range (±2 SD)')
    # ±1 SD inner band
    ax.fill_between(weeks, mid_arr - sd_arr, mid_arr + sd_arr,
                    color='#10b981', alpha=0.18, label='±1 SD band')

    # Boundary lines
    ax.plot(weeks, lo_arr, '--', color='#10b981', linewidth=1.2, alpha=0.6, dashes=(6,3))
    ax.plot(weeks, hi_arr, '--', color='#10b981', linewidth=1.2, alpha=0.6, dashes=(6,3))
    ax.plot(weeks, mid_arr, '-',  color='#34d399', linewidth=2.0, alpha=0.85, label='Median (50th percentile)')

    # ±1 SD borders
    ax.plot(weeks, mid_arr - sd_arr, ':', color='#6ee7b7', linewidth=1.0, alpha=0.45)
    ax.plot(weeks, mid_arr + sd_arr, ':', color='#6ee7b7', linewidth=1.0, alpha=0.45)

    # ── Measured point ───────────────────────────────────────────────────────
    lo_ga, hi_ga = HC_NORMAL_RANGES.get(ga_weeks, (None, None))
    status_color = '#10b981'
    status_label = 'NORMAL'
    if lo_ga and hi_ga:
        if hc_mm < lo_ga or hc_mm > hi_ga:
            status_color = '#ef4444'
            status_label = 'ABNORMAL'
        elif (hc_mm < lo_ga + (hi_ga - lo_ga) * 0.1 or
              hc_mm > hi_ga - (hi_ga - lo_ga) * 0.1):
            status_color = '#f59e0b'
            status_label = 'BORDERLINE'

    # Vertical GA reference line
    ax.axvline(x=ga_weeks, color=status_color, alpha=0.25, linewidth=1.0, linestyle='--')

    # Plot scan measurement
    ax.scatter([ga_weeks], [hc_mm], s=220, color=status_color, zorder=10,
               edgecolors='white', linewidths=1.8,
               label=f'This scan: {hc_mm} mm  [{status_label}]')

    # Glow effect (larger transparent dot behind)
    ax.scatter([ga_weeks], [hc_mm], s=600, color=status_color, alpha=0.15, zorder=9)
    ax.scatter([ga_weeks], [hc_mm], s=1200, color=status_color, alpha=0.06, zorder=8)

    # Annotation box
    z = metrics.get('z_score', 0)
    mae = metrics.get('mae_mm', 0)
    pct = metrics.get('pct_deviation', 0)
    ann_text = (
        f"  HC: {hc_mm} mm\n"
        f"  GA: ~{ga_weeks} wks\n"
        f"  Z-score: {z:+.2f}\n"
        f"  Deviation: {pct:+.1f}%\n"
        f"  MAE from median: {mae} mm\n"
        f"  Status: {status_label}"
    )
    bbox_props = dict(boxstyle='round,pad=0.6', facecolor='#1e0a4a', edgecolor=status_color,
                      alpha=0.92, linewidth=1.5)
    x_ann = ga_weeks + 1.5 if ga_weeks < 35 else ga_weeks - 9
    ax.annotate(ann_text, xy=(ga_weeks, hc_mm),
                xytext=(x_ann, hc_mm - 40 if hc_mm > 200 else hc_mm + 40),
                fontsize=9, color='#e2e8f0', fontfamily='monospace',
                bbox=bbox_props,
                arrowprops=dict(arrowstyle='->', color=status_color, lw=1.5))

    # ── Percentile labels on right axis ─────────────────────────────────────
    for label, arr, col, va in [
        ('+2 SD', hi_arr, '#10b981', 'bottom'),
        ('50th',  mid_arr, '#34d399', 'center'),
        ('-2 SD', lo_arr, '#10b981', 'top'),
    ]:
        ax.text(40.4, arr[-1], label, color=col, fontsize=7.5,
                va=va, ha='left', alpha=0.7)

    # ── Axes styling ─────────────────────────────────────────────────────────
    ax.set_xlim(11, 41.5)
    ax.set_ylim(30, 470)
    ax.set_xticks(range(12, 41, 2))
    ax.set_yticks(range(50, 451, 50))
    ax.tick_params(colors='#64748b', labelsize=9)
    for spine in ax.spines.values():
        spine.set_edgecolor('#1e1b4b')
    ax.grid(True, color='#1e1b4b', linewidth=0.6, alpha=0.7)
    ax.set_xlabel('Gestational Age (weeks)', color='#94a3b8', fontsize=11, labelpad=10)
    ax.set_ylabel('Head Circumference (mm)', color='#94a3b8', fontsize=11, labelpad=10)

    # ── Title ────────────────────────────────────────────────────────────────
    fig.text(0.5, 0.96,
             'Head Circumference Normogram — NeuroScan AI',
             ha='center', va='top', fontsize=14, fontweight='bold', color='#e2e8f0')
    fig.text(0.5, 0.92,
             'Reference: Hadlock et al. / ISUOG Biometry Charts  •  ±2 SD normal range',
             ha='center', va='top', fontsize=8.5, color='#475569')

    # ── Metrics table (bottom) ───────────────────────────────────────────────
    mid = metrics.get('mid_mm', '—')
    sd_val = metrics.get('sd', '—')
    table_data = [
        ['Measured HC', f'{hc_mm} mm'],
        ['Median for GA', f'{mid} mm'],
        ['±1 SD', f'±{sd_val} mm'],
        ['Z-score', f'{z:+.2f}'],
        ['% Deviation', f'{pct:+.1f}%'],
        ['MAE from median', f'{mae} mm'],
        ['Within ±2 SD?', '✓  YES' if metrics.get('within_2sd') else '✗  NO'],
        ['Status', status_label],
    ]
    table_x = 0.015
    table_y = 0.26
    col_widths = [0.16, 0.10]
    row_h = 0.038

    # Table background
    fig.patches.append(mpatches.FancyBboxPatch(
        (table_x - 0.01, table_y - 0.02), sum(col_widths) + 0.02,
        len(table_data) * row_h + 0.05,
        boxstyle='round,pad=0.01',
        facecolor='#100830', edgecolor='#312e81', linewidth=1.2,
        transform=fig.transFigure, zorder=3
    ))
    fig.text(table_x, table_y + len(table_data) * row_h + 0.015,
             'ACCURACY METRICS', fontsize=7.5, fontweight='bold',
             color='#a78bfa', transform=fig.transFigure)

    for i, (lbl, val) in enumerate(table_data):
        y = table_y + (len(table_data) - 1 - i) * row_h
        row_color = '#e2e8f0' if i < len(table_data)-1 else status_color
        fig.text(table_x, y, lbl, fontsize=8, color='#94a3b8',
                 transform=fig.transFigure)
        fig.text(table_x + col_widths[0], y, val, fontsize=8.5,
                 fontweight='bold', color=row_color,
                 transform=fig.transFigure, fontfamily='monospace')

    # ── Legend ───────────────────────────────────────────────────────────────
    legend = ax.legend(loc='upper left', framealpha=0.18, edgecolor='#312e81',
                       labelcolor='#cbd5e1', fontsize=8.5, facecolor='#0d0820')

    # ── Timestamp ────────────────────────────────────────────────────────────
    fig.text(0.98, 0.01, f'Generated: {datetime.now().strftime("%Y-%m-%d %H:%M")}  •  NeuroScan AI',
             ha='right', va='bottom', fontsize=7, color='#334155')

    plt.tight_layout(rect=[0.28, 0.04, 0.98, 0.91])
    plt.savefig(output_path, dpi=180, bbox_inches='tight',
                facecolor=fig.get_facecolor(), edgecolor='none')
    plt.close()
    print(f'✅  Chart saved → {output_path}')
    return metrics


# ── CLI ──────────────────────────────────────────────────────────────────────
if __name__ == '__main__':
    args = sys.argv[1:]
    hc_mm    = float(args[0]) if len(args) >= 1 else 169.8
    ga_weeks = int(args[1])   if len(args) >= 2 else 15
    out_path = args[2]        if len(args) >= 3 else 'hc_normogram.png'

    print(f'Generating HC normogram for HC={hc_mm} mm, GA={ga_weeks} weeks …')
    m = generate_chart(hc_mm, ga_weeks, out_path)
    print('\n── Accuracy Metrics ─────────────────────────')
    for k, v in m.items():
        print(f'  {k:<22} {v}')
    print('─────────────────────────────────────────────')
