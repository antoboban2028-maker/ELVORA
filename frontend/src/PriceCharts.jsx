import { BarChart3, LineChart } from "lucide-react";

const GRADE_COLORS = {
  Premium: "#203d2e",
  Standard: "#315d3d",
  Substandard: "#a47b32",
  Defects: "#b45309",
};

export function HistoricalTrendChart({
  trendSeries = [],
  predictedPoint = null,
  activeGradeFilter = "all",
}) {
  const visibleGrades =
    activeGradeFilter !== "all"
      ? [activeGradeFilter]
      : ["Premium", "Standard", "Substandard", "Defects"];

  const filteredPoints = trendSeries.filter((pt) =>
    visibleGrades.includes(pt.grade)
  );

  if (filteredPoints.length === 0) {
    return (
      <div className="flex h-64 flex-col items-center justify-center rounded-2xl border border-dashed border-[#d6cfb8] bg-[#faf8f2] p-6 text-center text-sm text-gray-500">
        <LineChart size={34} className="mb-2 text-[#315d3d]/45" />
        <p className="font-semibold text-[#203d2e]">
          No historical auction trend data available yet
        </p>
        <p className="mt-1 max-w-md text-xs">
          Once historical cardamom auction records are recorded by an administrator, grade-wise market price trends will display here.
        </p>
      </div>
    );
  }

  const dates = Array.from(
    new Set(filteredPoints.map((p) => p.auction_date))
  ).sort();

  const priceValues = filteredPoints.map((p) => Number(p.avg_price));
  if (predictedPoint?.predicted_price_per_kg) {
    priceValues.push(Number(predictedPoint.predicted_price_per_kg));
  }

  const rawMin = Math.min(...priceValues);
  const rawMax = Math.max(...priceValues);
  const span = Math.max(150, rawMax - rawMin);
  const minVal = Math.max(0, Math.floor((rawMin - span * 0.12) / 50) * 50);
  const maxVal = Math.ceil((rawMax + span * 0.12) / 50) * 50;
  const valRange = Math.max(1, maxVal - minVal);

  const width = 640;
  const height = 290;
  const padLeft = 60;
  const padRight = predictedPoint ? 52 : 24;
  const padTop = 22;
  const padBottom = 46;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const xDenom = Math.max(1, dates.length - (predictedPoint ? 0 : 1));
  const xPos = (dateIdx) =>
    dates.length === 1 && !predictedPoint
      ? padLeft + plotW / 2
      : padLeft + (dateIdx / xDenom) * plotW;
  const yPos = (val) =>
    padTop + plotH - ((val - minVal) / valRange) * plotH;

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) =>
    Math.round(minVal + t * valRange)
  );
  const xTickStep = Math.max(1, Math.ceil(dates.length / 5));

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-3 text-xs">
        {visibleGrades.map((g) => (
          <span key={g} className="inline-flex items-center gap-1.5 font-semibold text-[#203d2e]">
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: GRADE_COLORS[g] }}
            />
            {g}
          </span>
        ))}
        {predictedPoint && (
          <span className="inline-flex items-center gap-1.5 font-bold text-[#a47b32]">
            <span className="h-3 w-3 rotate-45 border-2 border-[#203d2e] bg-[#dfbd70]" />
            Predicted ({predictedPoint.grade})
          </span>
        )}
      </div>

      <div className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full min-w-[460px] rounded-2xl border border-[#e5dfcf] bg-[#faf8f2]"
          role="img"
          aria-label="Historical and Predicted Cardamom Price Trend Chart"
        >
          {yTicks.map((tick) => {
            const y = yPos(tick);
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#e5dfcf"
                  strokeDasharray="3 3"
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="10"
                  fill="#5c6b5e"
                >
                  ₹{tick}
                </text>
              </g>
            );
          })}

          {dates.map((d, idx) => {
            if (idx % xTickStep !== 0 && idx !== dates.length - 1) return null;
            const x = xPos(idx);
            return (
              <text
                key={d}
                x={x}
                y={height - 14}
                textAnchor="middle"
                fontSize="10"
                fill="#5c6b5e"
              >
                {d}
              </text>
            );
          })}

          {visibleGrades.map((grade) => {
            const gradePts = filteredPoints
              .filter((p) => p.grade === grade)
              .sort((a, b) => a.auction_date.localeCompare(b.auction_date));
            if (gradePts.length === 0) return null;

            const coords = gradePts.map((pt) => ({
              ...pt,
              x: xPos(dates.indexOf(pt.auction_date)),
              y: yPos(Number(pt.avg_price)),
            }));

            const pathD = coords
              .map((c, idx) => `${idx === 0 ? "M" : "L"} ${c.x} ${c.y}`)
              .join(" ");

            return (
              <g key={grade}>
                {coords.length > 1 && (
                  <path
                    d={pathD}
                    fill="none"
                    stroke={GRADE_COLORS[grade]}
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                )}
                {coords.map((c) => (
                  <circle
                    key={`${grade}-${c.auction_date}`}
                    cx={c.x}
                    cy={c.y}
                    r="4.5"
                    fill={GRADE_COLORS[grade]}
                    stroke="#ffffff"
                    strokeWidth="1.5"
                  >
                    <title>
                      {c.auction_date} • {grade}: ₹{c.avg_price}/kg ({c.total_quantity_kg} kg)
                    </title>
                  </circle>
                ))}
              </g>
            );
          })}

          {predictedPoint?.predicted_price_per_kg && (
            <g>
              {(() => {
                const px = padLeft + plotW;
                const py = yPos(Number(predictedPoint.predicted_price_per_kg));
                return (
                  <>
                    <line
                      x1={px}
                      y1={padTop}
                      x2={px}
                      y2={padTop + plotH}
                      stroke="#dfbd70"
                      strokeDasharray="4 4"
                    />
                    <rect
                      x={px - 6}
                      y={py - 6}
                      width="12"
                      height="12"
                      transform={`rotate(45 ${px} ${py})`}
                      fill="#dfbd70"
                      stroke="#203d2e"
                      strokeWidth="2"
                    >
                      <title>
                        Predicted ({predictedPoint.grade}, {predictedPoint.location}): ₹
                        {predictedPoint.predicted_price_per_kg}/kg
                      </title>
                    </rect>
                    <text
                      x={px}
                      y={height - 14}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight="bold"
                      fill="#7b5b1e"
                    >
                      Forecast
                    </text>
                  </>
                );
              })()}
            </g>
          )}
        </svg>
      </div>
    </div>
  );
}

export function GradeComparisonChart({
  gradeSummary = [],
  gradePredictedBenchmarks = null,
}) {
  const hasAnyValues =
    gradeSummary.some((g) => g.avg_price !== null) ||
    Boolean(gradePredictedBenchmarks);

  if (!hasAnyValues) {
    return (
      <div className="flex h-60 flex-col items-center justify-center rounded-2xl border border-dashed border-[#d6cfb8] bg-[#faf8f2] p-6 text-center text-sm text-gray-500">
        <BarChart3 size={32} className="mb-2 text-[#315d3d]/45" />
        <p className="font-semibold text-[#203d2e]">
          No grade-wise price comparison available yet
        </p>
        <p className="mt-1 text-xs">
          Grade averages and predicted benchmarks appear once historical records are available.
        </p>
      </div>
    );
  }

  const rows = gradeSummary.map((item) => {
    const predObj = gradePredictedBenchmarks?.[item.grade] || null;
    return {
      grade: item.grade,
      historicalAvg: item.avg_price !== null ? Number(item.avg_price) : 0,
      hasHistorical: item.avg_price !== null,
      predictedAvg: predObj ? Number(predObj.predicted_price_per_kg) : 0,
      hasPredicted: Boolean(predObj),
    };
  });

  const maxBarVal = Math.max(
    500,
    ...rows.flatMap((r) => [r.historicalAvg, r.predictedAvg])
  );
  const ceilMax = Math.ceil((maxBarVal * 1.15) / 200) * 200;

  const width = 560;
  const height = 260;
  const padLeft = 58;
  const padRight = 20;
  const padTop = 20;
  const padBottom = 42;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const groupW = plotW / rows.length;
  const yPos = (v) => padTop + plotH - (v / ceilMax) * plotH;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-4 text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold text-[#203d2e]">
          <span className="h-3 w-3 rounded bg-[#315d3d]" />
          Historical Avg (₹/kg)
        </span>
        {gradePredictedBenchmarks && (
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#7b5b1e]">
            <span className="h-3 w-3 rounded bg-[#dfbd70] border border-[#a47b32]" />
            Predicted Market Rate (₹/kg)
          </span>
        )}
      </div>

      <div className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full min-w-[420px] rounded-2xl border border-[#e5dfcf] bg-[#faf8f2]"
          role="img"
          aria-label="Grade-Wise Cardamom Price Comparison Chart"
        >
          {[0, 0.25, 0.5, 0.75, 1].map((t) => {
            const val = Math.round(ceilMax * t);
            const y = yPos(val);
            return (
              <g key={val}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#e5dfcf"
                  strokeDasharray="3 3"
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="10"
                  fill="#5c6b5e"
                >
                  ₹{val}
                </text>
              </g>
            );
          })}

          {rows.map((r, idx) => {
            const centerX = padLeft + groupW * idx + groupW / 2;
            const barW = r.hasPredicted ? 24 : 34;
            const histY = yPos(r.historicalAvg);
            const predY = yPos(r.predictedAvg);

            return (
              <g key={r.grade}>
                {r.hasHistorical && (
                  <rect
                    x={r.hasPredicted ? centerX - barW - 3 : centerX - barW / 2}
                    y={histY}
                    width={barW}
                    height={padTop + plotH - histY}
                    rx="4"
                    fill="#315d3d"
                  >
                    <title>{r.grade} Historical Avg: ₹{r.historicalAvg}/kg</title>
                  </rect>
                )}
                {r.hasPredicted && (
                  <rect
                    x={centerX + 3}
                    y={predY}
                    width={barW}
                    height={padTop + plotH - predY}
                    rx="4"
                    fill="#dfbd70"
                    stroke="#a47b32"
                    strokeWidth="1"
                  >
                    <title>{r.grade} Predicted Rate: ₹{r.predictedAvg}/kg</title>
                  </rect>
                )}
                <text
                  x={centerX}
                  y={height - 14}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="bold"
                  fill="#203d2e"
                >
                  {r.grade}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

export function ActualVsPredictedChart({ points = [] }) {
  if (!points || points.length === 0) return null;

  const width = 560;
  const height = 260;
  const padLeft = 58;
  const padRight = 24;
  const padTop = 20;
  const padBottom = 42;

  const allValues = points.flatMap((p) => [p.actual_price, p.predicted_price]);
  const rawMin = Math.min(...allValues);
  const rawMax = Math.max(...allValues);
  const span = Math.max(100, rawMax - rawMin);
  const minVal = Math.max(0, Math.floor((rawMin - span * 0.1) / 50) * 50);
  const maxVal = Math.ceil((rawMax + span * 0.1) / 50) * 50;
  const valueRange = Math.max(1, maxVal - minVal);

  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const xScale = (val) => padLeft + ((val - minVal) / valueRange) * plotW;
  const yScale = (val) => padTop + plotH - ((val - minVal) / valueRange) * plotH;

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) =>
    Math.round(minVal + t * valueRange)
  );

  return (
    <div className="overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full min-w-[420px] rounded-2xl border border-[#e5dfcf] bg-[#faf8f2]"
        role="img"
        aria-label="Actual versus Predicted Auction Price Evaluation Chart"
      >
        {ticks.map((tick) => {
          const x = xScale(tick);
          const y = yPosOrZero(yScale(tick));
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="#e5dfcf"
                strokeDasharray="3 3"
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                fontSize="10"
                fill="#5c6b5e"
              >
                ₹{tick}
              </text>
              <text
                x={x}
                y={height - padBottom + 16}
                textAnchor="middle"
                fontSize="10"
                fill="#5c6b5e"
              >
                ₹{tick}
              </text>
            </g>
          );
        })}

        <line
          x1={xScale(minVal)}
          y1={yScale(minVal)}
          x2={xScale(maxVal)}
          y2={yScale(maxVal)}
          stroke="#a47b32"
          strokeWidth="2"
          strokeDasharray="6 4"
        />

        {points.map((pt, idx) => (
          <circle
            key={`${pt.auction_date}-${pt.grade}-${idx}`}
            cx={xScale(pt.actual_price)}
            cy={yScale(pt.predicted_price)}
            r="5.5"
            fill="#315d3d"
            stroke="#ffffff"
            strokeWidth="1.5"
          >
            <title>
              {pt.auction_date} ({pt.grade}, {pt.location}): Actual ₹{pt.actual_price}/kg vs Predicted ₹
              {pt.predicted_price}/kg
            </title>
          </circle>
        ))}

        <text
          x={padLeft + plotW / 2}
          y={height - 6}
          textAnchor="middle"
          fontSize="11"
          fontWeight="bold"
          fill="#203d2e"
        >
          Actual Price (₹/kg)
        </text>
        <text
          x={14}
          y={padTop + plotH / 2}
          textAnchor="middle"
          fontSize="11"
          fontWeight="bold"
          fill="#203d2e"
          transform={`rotate(-90 14 ${padTop + plotH / 2})`}
        >
          Predicted Price (₹/kg)
        </text>
      </svg>
    </div>
  );
}

function yPosOrZero(v) {
  return Number.isFinite(v) ? v : 0;
}
