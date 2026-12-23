import colors from '../colors';

export const AR_COLOR = colors.ttahubBlue;
export const TR_COLOR = colors.ttahubMediumBlue;
export const LEFT_AXIS_WIDTH = 72;
export const CATEGORY_WIDTH = 108;
export const PLOT_HEIGHT = 360;
export const TOP_MARGIN = 10;
export const LABEL_MAX_CHARS = 14;
export const LABEL_LINE_HEIGHT = 18;

export const SORT_OPTIONS = [
  { value: 'total-desc', label: 'Total (high to low)' },
  { value: 'total-asc', label: 'Total (low to high)' },
  { value: 'category-asc', label: 'Goal Category (A-Z)' },
  { value: 'category-desc', label: 'Goal Category (Z-A)' },
];

// All three columns for CSV export.
export const TABLE_HEADINGS = ['Number of Activity Reports', 'Number of Training Report Sessions', 'Total'];
// Only the two non-total columns for the table widget — Total is rendered via showTotalColumn.
export const WIDGET_HEADINGS = ['Number of Activity Reports', 'Number of Training Report Sessions'];
export const FIRST_COLUMN = 'Goal category';

// Categories run left to right in array order, so the "first" item
// (e.g. highest total) is first in the array and appears at the far left.
export function sortDataForChart(data, sortOption) {
  if (!data || !Array.isArray(data)) return [];
  const sorted = [...data];
  const byCategory = (a, b) => a.category.localeCompare(b.category);
  switch (sortOption) {
    case 'total-asc':
      return sorted.sort((a, b) => (a.total - b.total) || byCategory(a, b));
    case 'category-asc':
      return sorted.sort(byCategory);
    case 'category-desc':
      return sorted.sort((a, b) => byCategory(b, a));
    default:
      // 'total-desc': highest total first, ties broken A-Z
      return sorted.sort((a, b) => (b.total - a.total) || byCategory(a, b));
  }
}

export function buildTabularData(data) {
  if (!data || !Array.isArray(data)) return [];
  return data.map((row, index) => ({
    heading: row.category,
    id: `${row.category.replace(/\s+/g, '-').toLowerCase()}-${index}`,
    data: [
      // sortKey values match what HorizontalTableWidget.Header generates via header.replaceAll(' ', '_')
      { value: row.activityReportCount, title: 'Number of Activity Reports', sortKey: 'Number_of_Activity_Reports' },
      { value: row.sessionReportCount, title: 'Number of Training Report Sessions', sortKey: 'Number_of_Training_Report_Sessions' },
      { value: row.total, title: 'Total', sortKey: 'Total', className: 'text-bold' },
    ],
  }));
}

// Sorts tabular data rows (built by buildTabularData) by sortOption.
// Uses the "natural" (non-Plotly-reversed) order: highest total first for total-desc, A-Z for category-asc, etc.
export function sortTabularData(tabularData, sortOption) {
  if (!tabularData || !Array.isArray(tabularData)) return [];
  const sorted = [...tabularData];
  const getTotal = (row) => {
    const cell = row.data.find((d) => d.sortKey === 'Total');
    return cell ? Number(cell.value) : 0;
  };
  switch (sortOption) {
    case 'total-desc':
      return sorted.sort((a, b) => (getTotal(b) - getTotal(a)) || a.heading.toLowerCase().localeCompare(b.heading.toLowerCase()));
    case 'total-asc':
      return sorted.sort((a, b) => (getTotal(a) - getTotal(b)) || a.heading.toLowerCase().localeCompare(b.heading.toLowerCase()));
    case 'category-asc':
      return sorted.sort((a, b) => a.heading.toLowerCase().localeCompare(b.heading.toLowerCase()));
    case 'category-desc':
      return sorted.sort((a, b) => b.heading.toLowerCase().localeCompare(a.heading.toLowerCase()));
    default:
      return sorted.sort((a, b) => (getTotal(b) - getTotal(a)) || a.heading.toLowerCase().localeCompare(b.heading.toLowerCase()));
  }
}

// Splits a category name into lines of at most maxChars characters so long
// names wrap under their bars instead of overlapping their neighbors.
export function wrapLabel(text, maxChars = LABEL_MAX_CHARS) {
  const lines = [];
  text.split(/\s+/).forEach((word) => {
    const last = lines.length - 1;
    if (last >= 0 && `${lines[last]} ${word}`.length <= maxChars) {
      lines[last] = `${lines[last]} ${word}`;
    } else {
      lines.push(word);
    }
  });
  return lines;
}

export function buildPlotlyTraces(sortedData, showAR, showTR) {
  // Always include both traces so Plotly reserves space for each in the group,
  // keeping bar widths consistent when one series is toggled off.
  // Activity Reports come first so they sit on the left of each group.
  const categories = sortedData.map((d) => d.category);
  return [
    {
      type: 'bar',
      name: 'Activity Reports',
      x: categories,
      y: sortedData.map((d) => d.activityReportCount),
      marker: { color: AR_COLOR },
      hovertemplate: '%{y}<extra></extra>',
      ...(showAR ? {} : { opacity: 0, hoverinfo: 'skip' }),
    },
    {
      type: 'bar',
      name: 'Training Sessions',
      x: categories,
      y: sortedData.map((d) => d.sessionReportCount),
      marker: { color: TR_COLOR },
      hovertemplate: '%{y}<extra></extra>',
      ...(showTR ? {} : { opacity: 0, hoverinfo: 'skip' }),
    },
  ];
}

// The bars chart and the fixed left axis chart share these dimensions so
// their plot areas line up exactly.
export function computeChartDimensions(sortedData, showAR, showTR, availableWidth) {
  const maxCount = sortedData.reduce(
    (acc, d) =>
      Math.max(acc, showAR ? d.activityReportCount : 0, showTR ? d.sessionReportCount : 0),
    1,
  );
  const yRangeMax = maxCount + Math.ceil(maxCount * 0.1);
  const maxLines = sortedData.reduce(
    (acc, d) => Math.max(acc, wrapLabel(d.category).length),
    1,
  );
  const bottomMargin = maxLines * LABEL_LINE_HEIGHT + 16;
  const height = TOP_MARGIN + PLOT_HEIGHT + bottomMargin;
  const width = Math.max(availableWidth, sortedData.length * CATEGORY_WIDTH);
  return {
    yRangeMax,
    bottomMargin,
    height,
    width,
  };
}

export function buildPlotlyChartLayout(sortedData, {
  yRangeMax, bottomMargin, height, width,
}) {
  return {
    barmode: 'group',
    // Without this, Plotly takes over touch gestures on the bars, so a swipe
    // there neither scrolls the graph sideways nor scrolls the page.
    dragmode: false,
    bargap: 0.3,
    bargroupgap: 0.1,
    height,
    width,
    hoverlabel: { bgcolor: '#000', bordercolor: '#000', font: { color: '#fff', size: 16 } },
    font: { color: colors.textInk },
    margin: {
      l: 0, r: 0, t: TOP_MARGIN, b: bottomMargin,
    },
    xaxis: {
      type: 'category',
      fixedrange: true,
      automargin: false,
      tickmode: 'array',
      tickvals: sortedData.map((d) => d.category),
      ticktext: sortedData.map((d) => wrapLabel(d.category).join('<br>')),
      // Keep labels flat. Left to itself, Plotly tilts them when they look
      // crowded, and tilted labels run past the bottom margin, which is sized
      // for wrapped, flat lines.
      tickangle: 0,
      tickfont: { size: 14 },
    },
    yaxis: {
      range: [0, yRangeMax],
      fixedrange: true,
      automargin: false,
      showticklabels: false,
      gridcolor: colors.baseLighter,
      zeroline: true,
      zerolinecolor: colors.textInk,
    },
    showlegend: false,
  };
}

// A narrow chart with only the left axis, drawn outside the scrolling area
// so the numbers and label stay in place while the bars scroll.
export function buildPlotlyLeftAxisLayout({ yRangeMax, bottomMargin, height }) {
  return {
    width: LEFT_AXIS_WIDTH,
    height,
    font: { color: colors.textInk },
    margin: {
      l: LEFT_AXIS_WIDTH - 1, r: 0, t: TOP_MARGIN, b: bottomMargin,
    },
    xaxis: { visible: false, fixedrange: true },
    yaxis: {
      range: [0, yRangeMax],
      fixedrange: true,
      automargin: false,
      showgrid: false,
      zeroline: false,
      title: { text: 'Number of approved reports', standoff: 8 },
    },
    showlegend: false,
  };
}
