import React, { useState, useMemo } from 'react';

interface ChartDataPoint {
  label: string;
  value: number;
}

interface XPChartProps {
  data: ChartDataPoint[];
}

const XPChart: React.FC<XPChartProps> = ({ data }) => {
  const [activePoint, setActivePoint] = useState<ChartDataPoint | null>(null);
  const [tooltipPosition, setTooltipPosition] = useState({ x: 0, y: 0 });

  const width = 500;
  const height = 200;
  const padding = 40;

  const { points, path, areaPath, xLabels, yLabels } = useMemo(() => {
    if (data.length < 2) {
      return { points: [], path: '', areaPath: '', xLabels: [], yLabels: [] };
    }

    const minX = 0;
    const maxX = data.length - 1;
    const minY = Math.min(...data.map(d => d.value));
    const maxY = Math.max(...data.map(d => d.value));
    
    // Add some buffer to the y-axis
    const yRange = maxY - minY;
    const effectiveMinY = Math.max(0, minY - yRange * 0.1);
    const effectiveMaxY = maxY + yRange * 0.1;
    
    const scaleX = (val: number) => padding + (val - minX) / (maxX - minX) * (width - 2 * padding);
    const scaleY = (val: number) => height - padding - (val - effectiveMinY) / (effectiveMaxY - effectiveMinY) * (height - 2 * padding);

    const scaledPoints = data.map((d, i) => ({
      x: scaleX(i),
      y: scaleY(d.value),
      original: d,
    }));

    const pathData = scaledPoints.map((p, i) => (i === 0 ? 'M' : 'L') + `${p.x} ${p.y}`).join(' ');
    
    const areaPathData = `${pathData} V ${height - padding} H ${padding} Z`;
    
    const xLabelPoints = data.map((d, i) => ({
      x: scaleX(i),
      label: d.label
    }));

    const yLabelCount = 5;
    const yLabelPoints = Array.from({ length: yLabelCount }).map((_, i) => {
        const value = Math.round(effectiveMinY + i * ((effectiveMaxY-effectiveMinY) / (yLabelCount - 1)));
        return {
            y: scaleY(value),
            label: value,
        };
    });

    return { points: scaledPoints, path: pathData, areaPath: areaPathData, xLabels: xLabelPoints, yLabels: yLabelPoints };
  }, [data]);

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const svg = e.currentTarget;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const cursorPoint = pt.matrixTransform(svg.getScreenCTM()?.inverse());
    
    let closestPoint = points[0];
    let minDistance = Infinity;
    
    points.forEach(p => {
        const distance = Math.abs(p.x - cursorPoint.x);
        if (distance < minDistance) {
            minDistance = distance;
            closestPoint = p;
        }
    });
    
    if (minDistance < 20) { // activate tooltip if cursor is close enough
        setActivePoint(closestPoint.original);
        setTooltipPosition({ x: closestPoint.x, y: closestPoint.y });
    } else {
        setActivePoint(null);
    }
  };

  const handleMouseLeave = () => {
    setActivePoint(null);
  };

  if (data.length < 2) {
    return (
        <div className="h-48 flex items-center justify-center bg-[rgb(var(--muted))] rounded-lg text-sm text-[rgb(var(--muted-foreground))]">
            Not enough data to display chart. Complete more challenges!
        </div>
    );
  }

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto"
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
      >
        {/* Y-Axis Grid Lines & Labels */}
        {yLabels.map(({ y, label }) => (
          <g key={`y-grid-${label}`}>
            <line
              className="chart-grid-line"
              x1={padding} y1={y}
              x2={width - padding} y2={y}
              strokeWidth="1"
              strokeDasharray="2,2"
            />
            <text
              className="chart-text chart-y-label"
              x={padding - 8} y={y + 3}
              textAnchor="end"
              fontSize="12"
            >
              {label}
            </text>
          </g>
        ))}
        
        {/* X-Axis Labels */}
        {xLabels.map(({ x, label }) => (
           <text
              key={`x-label-${label}`}
              className="chart-text chart-x-label"
              x={x} y={height - padding + 16}
              textAnchor="middle"
              fontSize="12"
            >
              {label}
            </text>
        ))}

        {/* Gradient Definition */}
        <defs>
          <linearGradient id="areaGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" className="chart-gradient-start" />
            <stop offset="100%" className="chart-gradient-end" />
          </linearGradient>
        </defs>

        {/* Area Path */}
        <path d={areaPath} className="chart-area" />

        {/* Line Path */}
        <path
          d={path}
          className="path-animate chart-line"
        />
        
        {/* Circles for data points */}
        {points.map((p, i) => (
          <circle
            key={i}
            className="chart-point"
            cx={p.x}
            cy={p.y}
            r="4"
          />
        ))}

        {/* Tooltip */}
        {activePoint && (
           <g transform={`translate(${tooltipPosition.x}, ${tooltipPosition.y})`}>
                <rect className="chart-tooltip-bg" x="-40" y="-45" width="80" height="35" rx="5" />
                <text className="chart-tooltip-text" x="0" y="-22" textAnchor="middle" fontSize="14" fontWeight="bold">
                    {activePoint.value} XP
                </text>
            </g>
        )}
      </svg>
      <style>{`
        .chart-grid-line { stroke: rgb(var(--border)); }
        .chart-text { fill: rgb(var(--muted-foreground)); }
        .chart-gradient-start { stop-color: rgb(var(--accent)); stop-opacity: 0.4; }
        .chart-gradient-end { stop-color: rgb(var(--accent)); stop-opacity: 0.05; }
        .chart-area { fill: url(#areaGradient); }
        .chart-line { stroke: rgb(var(--accent)); fill: none; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
        .chart-point { fill: rgb(var(--accent)); stroke: rgb(var(--card)); stroke-width: 2; }
        .chart-tooltip-bg { fill: rgb(var(--primary)); }
        .chart-tooltip-text { fill: rgb(var(--primary-foreground)); }

        .path-animate {
          stroke-dasharray: 1000;
          stroke-dashoffset: 1000;
          animation: dash 1.5s ease-in-out forwards;
        }
        @keyframes dash {
          to {
            stroke-dashoffset: 0;
          }
        }
      `}</style>
    </div>
  );
};

export default XPChart;