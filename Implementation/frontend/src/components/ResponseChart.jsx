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

function ResponseChart({ data }) {
  if (data.length === 0) {
    return <p className="muted-copy">No frequency samples imported.</p>
  }

  return (
    <div aria-label="Frequency response chart" className="response-chart">
      <ResponsiveContainer height={220} width="100%">
        <LineChart data={data} margin={{ top: 10, right: 18, left: 0, bottom: 8 }}>
          <CartesianGrid stroke="#e9eef0" strokeDasharray="3 3" />
          <XAxis
            dataKey="freq"
            domain={[0, 'dataMax']}
            label={{ value: 'Frequency (Hz)', position: 'insideBottom', offset: -3 }}
            tick={{ fill: '#77838a', fontSize: 10 }}
            tickLine={false}
            type="number"
          />
          <YAxis
            label={{ value: 'Magnitude (mm)', angle: -90, position: 'insideLeft' }}
            tick={{ fill: '#77838a', fontSize: 10 }}
            tickLine={false}
            width={48}
          />
          <Tooltip
            formatter={(value) => [`${value} mm`, 'Magnitude']}
            labelFormatter={(value) => `${value} Hz`}
          />
          <ReferenceLine
            label={{ value: '50 Hz assessment boundary', fill: '#a35f28', fontSize: 9 }}
            stroke="#d28b4d"
            strokeDasharray="4 4"
            x={50}
          />
          <ReferenceLine
            label={{ value: '15 mm limit', fill: '#a94747', fontSize: 9 }}
            stroke="#c76e6e"
            strokeDasharray="4 4"
            y={15}
          />
          <Line
            activeDot={{ r: 4 }}
            dataKey="magnitude"
            dot={{ r: 3, strokeWidth: 0 }}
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

export default ResponseChart
