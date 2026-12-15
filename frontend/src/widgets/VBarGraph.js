import PropTypes from 'prop-types';
import React, { useEffect, useState } from 'react';
// https://github.com/plotly/react-plotly.js/issues/135#issuecomment-501398125
import createPlotlyComponent from 'react-plotly.js/factory';
import colors from '../colors';
import NoResultsFound from '../components/NoResultsFound';
import useSize from '../hooks/useSize';
import { AXIS_TITLE_FONT, PLOT_HEIGHT, PLOT_MARGIN, X_AXIS_TICKS } from './lineGraphLayout';
import './VBarGraph.css';

let Plot = null;
import('plotly.js-basic-dist').then((Plotly) => {
  Plot = createPlotlyComponent(Plotly);
});

function VBarGraph({
  data,
  yAxisLabel,
  xAxisLabel,
  widgetRef,
  widthOffset,
  lineGraphStyle,
  yAxisTickStep,
}) {
  const [plot, updatePlot] = useState({});
  const size = useSize(data.length > 0 ? widgetRef : null);

  useEffect(() => {
    if (!data || !Array.isArray(data) || !size) {
      return;
    }

    const names = [];
    const counts = [];

    data.forEach((dataPoint) => {
      names.push(dataPoint.name);
      counts.push(dataPoint.count);
    });

    const trace = {
      type: 'bar',
      x: names,
      y: counts,
      hoverinfo: 'y',
      marker: {
        color: colors.ttahubMediumBlue,
      },
    };

    const layout = {
      bargap: 0.5,
      height: lineGraphStyle ? PLOT_HEIGHT : 350,
      width: size.width - widthOffset,
      hoverlabel: {
        bgcolor: '#000',
        bordercolor: '#000',
        font: {
          color: '#fff',
          size: 16,
        },
      },
      font: {
        color: '#1b1b1b',
      },
      margin: lineGraphStyle
        ? PLOT_MARGIN
        : {
            l: 80,
            pad: 20,
            t: 24,
          },
      xaxis: {
        automargin: true,
        autorange: true,
        tickangle: 0,
        ...(lineGraphStyle ? X_AXIS_TICKS : {}),
        title: {
          text: xAxisLabel,
          standoff: 40,
          ...(lineGraphStyle ? { font: AXIS_TITLE_FONT } : {}),
        },
        standoff: 20,
      },
      yaxis: {
        hoverformat: ',.2f',
        tickformat: ',.0d',
        autorange: true,
        ...(yAxisTickStep ? { tick0: 0, dtick: yAxisTickStep } : {}),
        title: {
          text: yAxisLabel,
          standoff: 20,
          ...(lineGraphStyle ? { font: AXIS_TITLE_FONT } : {}),
        },
      },
      hovermode: 'none',
    };

    updatePlot({
      data: [trace],
      layout,
      config: {
        responsive: true,
        displayModeBar: false,
        hovermode: 'none',
      },
    });
  }, [data, xAxisLabel, size, yAxisLabel, widthOffset, lineGraphStyle, yAxisTickStep]);

  if (!data || data.length === 0) {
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
      <Plot data={plot.data} layout={plot.layout} config={plot.config} />
    </div>
  );
}

VBarGraph.propTypes = {
  data: PropTypes.arrayOf(
    PropTypes.shape({
      category: PropTypes.string,
      count: PropTypes.number,
    })
  ),
  yAxisLabel: PropTypes.string.isRequired,
  xAxisLabel: PropTypes.string.isRequired,
  widgetRef: PropTypes.shape({ current: PropTypes.instanceOf(Element) }).isRequired,
  widthOffset: PropTypes.number,
  // Use LineGraph's height, margins, x-axis ticks and axis title font so the charts match side by side
  lineGraphStyle: PropTypes.bool,
  yAxisTickStep: PropTypes.number,
};

VBarGraph.defaultProps = {
  data: [],
  widthOffset: 40,
  lineGraphStyle: false,
  yAxisTickStep: null,
};

export default VBarGraph;
