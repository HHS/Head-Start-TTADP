import colors from '../colors';

// Plotly layout values shared by LineGraph and charts that need to visually match it
export const AXIS_TITLE_FONT = {
  family: 'Source Sans Pro Web, Helvetica Neue, Helvetica, Roboto, Arial, sans-serif',
  size: 18,
  color: colors.textInk,
};

export const PLOT_MARGIN = {
  l: 50,
  t: 0,
  r: 0,
  b: 68,
};

export const X_AXIS_TICKS = {
  ticks: 'outside',
  ticklen: 5,
  tickwidth: 1,
  tickcolor: '#000',
  tickangle: 0,
  automargin: true,
};

export const PLOT_HEIGHT = 320;
