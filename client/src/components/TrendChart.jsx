// Spent vs. income for the last few months, drawn as a simple SVG bar chart.
// No chart library: each month is a pair of bars scaled to the largest value.
export default function TrendChart({ months }) {
  if (!months || months.length === 0) return null;

  const width = 640;
  const height = 200;
  const padTop = 16;
  const padBottom = 28;
  const plotHeight = height - padTop - padBottom;
  const max = Math.max(...months.flatMap((m) => [m.spent, m.income]), 1);
  const groupWidth = width / months.length;
  const barWidth = Math.min(28, groupWidth / 3);

  const y = (v) => padTop + plotHeight - (v / max) * plotHeight;

  return (
    <div className="chart">
      <div className="legend small">
        <span><i className="swatch out-bg" /> Spent</span>
        <span><i className="swatch in-bg" /> Income</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Spent and income by month">
        <line x1="0" x2={width} y1={padTop + plotHeight} y2={padTop + plotHeight} className="axis" />
        {months.map((m, i) => {
          const center = groupWidth * i + groupWidth / 2;
          return (
            <g key={m.month}>
              <rect
                x={center - barWidth - 2}
                y={y(m.spent)}
                width={barWidth}
                height={padTop + plotHeight - y(m.spent)}
                rx="3"
                className="out-fill"
              >
                <title>{`${shortMonth(m.month)} spent: $${m.spent.toFixed(2)}`}</title>
              </rect>
              <rect
                x={center + 2}
                y={y(m.income)}
                width={barWidth}
                height={padTop + plotHeight - y(m.income)}
                rx="3"
                className="in-fill"
              >
                <title>{`${shortMonth(m.month)} income: $${m.income.toFixed(2)}`}</title>
              </rect>
              <text x={center} y={height - 8} textAnchor="middle" className="tick">
                {shortMonth(m.month)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function shortMonth(m) {
  const [y, mo] = m.split('-').map(Number);
  return new Date(y, mo - 1, 1).toLocaleString('en-US', { month: 'short' });
}
