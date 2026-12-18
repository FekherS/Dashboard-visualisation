import { useMemo } from 'react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { mergeFrequencyResponses } from '../utils/analysis.js'

const PASS_COLOR = '#16806b'
const FAIL_COLOR = '#c65353'

function StatusDot({ cx, cy, payload }) {
  if (cx === undefined || cy === undefined) return null

  return (
    <circle
      cx={cx}
      cy={cy}
      fill={payload.result === 'pass' ? PASS_COLOR : FAIL_COLOR}
      r={4}
      stroke="#fff"
      strokeWidth={1.5}
    />
  )
}

export function PeakTrendChart({ data, startRevision, endRevision }) {
  if (!data.some((entry) => entry.peak_magnitude !== null)) {
    return <p className="domain-empty">No peak measurements are available.</p>
  }

  return (
    <>
      <div aria-label="Pass and fail legend" className="chart-legend">
        <span><i className="legend-dot pass-dot" />Pass</span>
        <span><i className="legend-dot fail-dot" />Fail</span>
      </div>
      <div aria-label="Peak magnitude by revision" className="analysis-chart">
        <ResponsiveContainer height={270} width="100%">
          <LineChart data={data} margin={{ top: 10, right: 18, left: 8, bottom: 12 }}>
            <CartesianGrid stroke="#e9eef0" strokeDasharray="3 3" />
            <XAxis
              allowDataOverflow
              allowDecimals={false}
              dataKey="revision"
              domain={[startRevision, endRevision]}
              label={{ value: 'Revision', position: 'insideBottom', offset: -6 }}
              tick={{ fill: '#77838a', fontSize: 10 }}
              type="number"
            />
            <YAxis
              label={{ value: 'Peak magnitude (mm)', angle: -90, position: 'insideLeft' }}
              tick={{ fill: '#77838a', fontSize: 10 }}
              width={52}
            />
            <Tooltip
              formatter={(value, name, entry) => [
                value === null || value === undefined
                  ? 'No measurement'
                  : `${value} mm${entry.payload.peak_freq === null ? '' : ` at ${entry.payload.peak_freq} Hz`}`,
                name,
              ]}
              labelFormatter={(value) => `Revision ${value}`}
            />
            <ReferenceLine
              label={{ value: '15 mm limit', fill: '#a94747', fontSize: 10 }}
              stroke="#c76e6e"
              strokeDasharray="4 4"
              y={15}
            />
            <Line
              connectNulls
              dataKey="peak_magnitude"
              dot={<StatusDot />}
              name="Peak magnitude"
              stroke="#687b83"
              strokeWidth={2}
              type="linear"
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </>
  )
}

export function ResponseComparisonChart({
  comparisonLabel,
  comparisonPoints,
  primaryLabel,
  primaryPoints,
  showPassLimit = false,
}) {
  const data = useMemo(
    () => mergeFrequencyResponses(primaryPoints, comparisonPoints),
    [comparisonPoints, primaryPoints],
  )

  if (data.length === 0) {
    return <p className="domain-empty">No frequency samples are available to compare.</p>
  }

  return (
    <>
      <div aria-label="Revision colors" className="chart-legend">
        <span><i aria-hidden="true" className="legend-line primary-line" />{primaryLabel}</span>
        {comparisonPoints.length > 0 && (
          <span>
            <i aria-hidden="true" className="legend-line comparison-line" />
            {comparisonLabel}
          </span>
        )}
      </div>
      <div aria-label="Frequency response comparison chart" className="analysis-chart">
        <ResponsiveContainer height={270} width="100%">
          <LineChart data={data} margin={{ top: 10, right: 18, left: 8, bottom: 12 }}>
            <CartesianGrid stroke="#e9eef0" strokeDasharray="3 3" />
            <XAxis
              dataKey="frequency"
              domain={[0, 'dataMax']}
              label={{ value: 'Frequency (Hz)', position: 'insideBottom', offset: -6 }}
              tick={{ fill: '#77838a', fontSize: 10 }}
              type="number"
            />
            <YAxis
              label={{ value: 'Magnitude (mm)', angle: -90, dy: 10, position: 'insideLeft' }}
              tick={{ fill: '#77838a', fontSize: 10 }}
              width={68}
            />
            <Tooltip
              formatter={(value) => [`${value} mm`, 'Magnitude']}
              labelFormatter={(value) => `${value} Hz`}
            />
            <ReferenceLine
              ifOverflow="extendDomain"
              label={{ value: '50 Hz assessment boundary', fill: '#a35f28', fontSize: 10 }}
              stroke="#d28b4d"
              strokeDasharray="4 4"
              x={50}
            />
            {showPassLimit && (
              <ReferenceLine
                ifOverflow="extendDomain"
                label={{ value: '15 mm limit', fill: '#a94747', fontSize: 10 }}
                stroke="#c76e6e"
                strokeDasharray="4 4"
                y={15}
              />
            )}
            <Line
              connectNulls
              dataKey="primary"
              name={primaryLabel}
              stroke="#16806b"
              strokeWidth={2}
              type="monotone"
            />
            {comparisonPoints.length > 0 && (
              <Line
                connectNulls
                dataKey="comparison"
                name={comparisonLabel}
                stroke="#d28b4d"
                strokeDasharray="6 4"
                strokeWidth={2}
                type="monotone"
              />
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </>
  )
}

export function FrequencyTrendChart({ data }) {
  if (!data.some((entry) => entry.magnitude !== null)) {
    return <p className="domain-empty">No revision contains a sample at this frequency.</p>
  }

  return (
    <div aria-label="Magnitude at selected frequency by revision" className="analysis-chart">
      <ResponsiveContainer height={270} width="100%">
        <LineChart data={data} margin={{ top: 10, right: 18, left: 8, bottom: 12 }}>
          <CartesianGrid stroke="#e9eef0" strokeDasharray="3 3" />
          <XAxis
            allowDecimals={false}
            dataKey="revision"
            domain={['dataMin', 'dataMax']}
            label={{ value: 'Revision', position: 'insideBottom', offset: -6 }}
            tick={{ fill: '#77838a', fontSize: 10 }}
            type="number"
          />
          <YAxis
            label={{ value: 'Magnitude (mm)', angle: -90, dy: 10, position: 'insideLeft' }}
            tick={{ fill: '#77838a', fontSize: 10 }}
            width={68}
          />
          <Tooltip
            formatter={(value) => [`${value} mm`, 'Magnitude']}
            labelFormatter={(value) => `Revision ${value}`}
          />
          <Line
            connectNulls
            dataKey="magnitude"
            name="Magnitude"
            stroke="#16806b"
            strokeWidth={2}
            type="monotone"
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
