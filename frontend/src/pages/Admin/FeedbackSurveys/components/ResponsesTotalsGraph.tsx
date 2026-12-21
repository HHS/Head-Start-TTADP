import React, { type RefObject, useEffect, useState } from 'react';
// https://github.com/plotly/react-plotly.js/issues/135#issuecomment-501398125
import createPlotlyComponent from 'react-plotly.js/factory';
import colors from '../../../../colors';
import NoResultsFound from '../../../../components/NoResultsFound';
import useSize from '../../../../hooks/useSize';
import { AXIS_TITLE_FONT, PLOT_HEIGHT, PLOT_MARGIN, X_AXIS_TICKS } from './chartLayout';

let Plot = null;
import('plotly.js-basic-dist').then((Plotly) => {
  Plot = createPlotlyComponent(Plotly);
});

interface ResponsesTotalsGraphProps {
  data: { name: string; count: number }[];
  xAxisLabel: string;
  yAxisLabel: string;
  widgetRef: RefObject<HTMLDivElement>;
  yAxisTickStep?: number | null;
}

/**
 * Bar chart of yes/no totals for the feedback survey responses page. Based on VBarGraph, but
 * sized and styled like LineGraph so it lines up with the monthly line graph beside it.
 */
export default function ResponsesTotalsGraph({
  data,
  xAxisLabel,
  yAxisLabel,
  widgetRef,
  yAxisTickStep = null,
}: ResponsesTotalsGraphProps) {
  const [plot, updatePlot] = useState<{ data?: unknown[]; layout?: object; config?: object }>({});
  const size = useSize(data.length > 0 ? widgetRef : null) as DOMRectReadOnly | undefined;

  useEffect(() => {
    if (!size) {
      return;
    }

    updatePlot({
      data: [
        {
          type: 'bar',
          x: data.map(({ name }) => name),
          y: data.map(({ count }) => count),
          hoverinfo: 'y',
          marker: { color: colors.ttahubMediumBlue },
        },
      ],
      layout: {
        bargap: 0.5,
        height: PLOT_HEIGHT,
        width: size.width,
        margin: PLOT_MARGIN,
        xaxis: {
          ...X_AXIS_TICKS,
          autorange: true,
          title: { text: xAxisLabel, standoff: 40, font: AXIS_TITLE_FONT },
        },
        yaxis: {
          tickformat: ',.0d',
          autorange: true,
          ...(yAxisTickStep ? { tick0: 0, dtick: yAxisTickStep } : {}),
          title: { text: yAxisLabel, standoff: 20, font: AXIS_TITLE_FONT },
        },
        hovermode: 'none',
      },
      config: { responsive: true, displayModeBar: false },
    });
  }, [data, size, xAxisLabel, yAxisLabel, yAxisTickStep]);

  if (data.length === 0) {
    return (
      <div
        className="position-relative margin-bottom-3 display-flex flex-justify-center"
        ref={widgetRef}
      >
        <NoResultsFound />
      </div>
    );
  }

  return (
    <div className="display-flex flex-align-center position-relative" ref={widgetRef}>
      {Plot && <Plot data={plot.data} layout={plot.layout} config={plot.config} />}
    </div>
  );
}
