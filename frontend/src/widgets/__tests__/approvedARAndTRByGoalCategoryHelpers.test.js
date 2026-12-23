import '@testing-library/jest-dom';
import {
  sortDataForChart,
  buildTabularData,
  buildPlotlyTraces,
  computeChartDimensions,
  buildPlotlyChartLayout,
  buildPlotlyLeftAxisLayout,
  wrapLabel,
  CATEGORY_WIDTH,
  LEFT_AXIS_WIDTH,
} from '../approvedARAndTRByGoalCategoryHelpers';

const mockData = [
  { category: 'Mental Health', activityReportCount: 120, sessionReportCount: 30, total: 150 },
  { category: 'School Readiness', activityReportCount: 50, sessionReportCount: 10, total: 60 },
  {
    category: 'Professional Development',
    activityReportCount: 80,
    sessionReportCount: 15,
    total: 95,
  },
];

describe('approvedARAndTRByGoalCategoryHelpers', () => {
  describe('sortDataForChart', () => {
    const tied = [
      { category: 'Governance', activityReportCount: 1, sessionReportCount: 0, total: 1 },
      { category: 'Child Safety', activityReportCount: 1, sessionReportCount: 0, total: 1 },
      { category: 'Fiscal Management', activityReportCount: 1, sessionReportCount: 0, total: 1 },
      { category: 'Family Engagement', activityReportCount: 1, sessionReportCount: 0, total: 1 },
    ];

    it('returns empty array for null data', () => {
      expect(sortDataForChart(null, 'total-desc')).toEqual([]);
    });

    it('returns empty array for non-array data', () => {
      expect(sortDataForChart('not-an-array', 'total-desc')).toEqual([]);
    });

    it('sorts total-desc: highest total first so it appears at the far left', () => {
      const result = sortDataForChart(mockData, 'total-desc');
      expect(result.map((d) => d.total)).toEqual([150, 95, 60]);
    });

    it('sorts total-desc: breaks ties A-Z', () => {
      const result = sortDataForChart(tied, 'total-desc');
      expect(result.map((d) => d.category)).toEqual([
        'Child Safety', 'Family Engagement', 'Fiscal Management', 'Governance',
      ]);
    });

    it('sorts total-asc: lowest total first', () => {
      const result = sortDataForChart(mockData, 'total-asc');
      expect(result.map((d) => d.total)).toEqual([60, 95, 150]);
    });

    it('sorts total-asc: breaks ties A-Z', () => {
      const result = sortDataForChart(tied, 'total-asc');
      expect(result[0].category).toBe('Child Safety');
      expect(result[result.length - 1].category).toBe('Governance');
    });

    it('sorts category-asc: A first', () => {
      const result = sortDataForChart(mockData, 'category-asc');
      expect(result.map((d) => d.category)).toEqual([
        'Mental Health', 'Professional Development', 'School Readiness',
      ]);
    });

    it('sorts category-desc: Z first', () => {
      const result = sortDataForChart(mockData, 'category-desc');
      expect(result.map((d) => d.category)).toEqual([
        'School Readiness', 'Professional Development', 'Mental Health',
      ]);
    });

    it('defaults to total-desc sort for unknown sort option', () => {
      const result = sortDataForChart(mockData, 'unknown-option');
      expect(result.map((d) => d.total)).toEqual([150, 95, 60]);
    });

    it('does not mutate the input', () => {
      const input = [...mockData];
      sortDataForChart(input, 'category-desc');
      expect(input).toEqual(mockData);
    });
  });

  describe('buildTabularData', () => {
    it('returns empty array for null data', () => {
      expect(buildTabularData(null)).toEqual([]);
    });

    it('returns empty array for non-array data', () => {
      expect(buildTabularData('not-an-array')).toEqual([]);
    });

    it('maps data rows to tabular format with heading and data cells', () => {
      const result = buildTabularData(mockData);
      expect(result).toHaveLength(3);
      expect(result[0].heading).toBe('Mental Health');
      expect(result[0].data[0].value).toBe(120);
      expect(result[0].data[0].sortKey).toBe('Number_of_Activity_Reports');
      expect(result[0].data[1].value).toBe(30);
      expect(result[0].data[1].sortKey).toBe('Number_of_Training_Report_Sessions');
      expect(result[0].data[2].value).toBe(150);
      expect(result[0].data[2].sortKey).toBe('Total');
      expect(result[0].data[2].className).toBe('text-bold');
    });

    it('generates a stable id from category name and index', () => {
      const result = buildTabularData(mockData);
      expect(result[0].id).toBe('mental-health-0');
      expect(result[1].id).toBe('school-readiness-1');
    });
  });

  describe('wrapLabel', () => {
    it('keeps a short name on one line', () => {
      expect(wrapLabel('FEI')).toEqual(['FEI']);
      expect(wrapLabel('Mental Health')).toEqual(['Mental Health']);
    });

    it('wraps a long name onto more than one line at word breaks', () => {
      expect(wrapLabel('Professional Development')).toEqual(['Professional', 'Development']);
      expect(wrapLabel('Child Safety and Health Services')).toEqual([
        'Child Safety', 'and Health', 'Services',
      ]);
    });

    it('keeps a single word longer than the limit whole', () => {
      expect(wrapLabel('Supercalifragilistic')).toEqual(['Supercalifragilistic']);
    });

    it('honors a custom limit', () => {
      expect(wrapLabel('Mental Health', 6)).toEqual(['Mental', 'Health']);
    });
  });

  describe('buildPlotlyTraces', () => {
    it('includes Activity Reports first (left) and Training Sessions second (right)', () => {
      const traces = buildPlotlyTraces(mockData, true, true);
      expect(traces.map((t) => t.name)).toEqual(['Activity Reports', 'Training Sessions']);
    });

    it('draws vertical bars with categories along the bottom', () => {
      const traces = buildPlotlyTraces(mockData, true, true);
      traces.forEach((t) => {
        expect(t.orientation).toBeUndefined();
        expect(t.x).toEqual(['Mental Health', 'School Readiness', 'Professional Development']);
        expect(t.hovertemplate).toBe('%{y}<extra></extra>');
      });
    });

    it('uses the existing colors', () => {
      const [arTrace, trTrace] = buildPlotlyTraces(mockData, true, true);
      expect(arTrace.marker.color.toLowerCase()).toBe('#264a64');
      expect(trTrace.marker.color.toLowerCase()).toBe('#336a90');
    });

    it('hides AR trace (opacity 0) when showAR is false', () => {
      const [arTrace, trTrace] = buildPlotlyTraces(mockData, false, true);
      expect(arTrace.opacity).toBe(0);
      expect(arTrace.hoverinfo).toBe('skip');
      expect(trTrace.opacity).toBeUndefined();
    });

    it('hides TR trace (opacity 0) when showTR is false', () => {
      const [arTrace, trTrace] = buildPlotlyTraces(mockData, true, false);
      expect(trTrace.opacity).toBe(0);
      expect(arTrace.opacity).toBeUndefined();
    });

    it('hides both traces (opacity 0) when both showAR and showTR are false', () => {
      const traces = buildPlotlyTraces(mockData, false, false);
      expect(traces).toHaveLength(2);
      expect(traces.every((t) => t.opacity === 0)).toBe(true);
    });

    it('uses report counts as y values', () => {
      const [arTrace, trTrace] = buildPlotlyTraces(mockData, true, true);
      expect(arTrace.y).toEqual([120, 50, 80]);
      expect(trTrace.y).toEqual([30, 10, 15]);
    });
  });

  describe('computeChartDimensions', () => {
    it('sizes the y range above the largest visible count', () => {
      expect(computeChartDimensions(mockData, true, true, 800).yRangeMax).toBe(132);
    });

    it('uses only AR counts when showTR is false', () => {
      expect(computeChartDimensions(mockData, true, false, 800).yRangeMax).toBe(132);
    });

    it('uses only TR counts when showAR is false', () => {
      expect(computeChartDimensions(mockData, false, true, 800).yRangeMax).toBe(33);
    });

    it('falls back to a minimum y range of 2 when both series are hidden', () => {
      expect(computeChartDimensions(mockData, false, false, 800).yRangeMax).toBe(2);
    });

    it('fills the available width when every category fits', () => {
      expect(computeChartDimensions(mockData, true, true, 800).width).toBe(800);
    });

    it('grows wider than the available width when categories do not fit', () => {
      const many = Array.from({ length: 20 }, (_, i) => ({
        category: `Category ${i}`, activityReportCount: 1, sessionReportCount: 1, total: 2,
      }));
      expect(computeChartDimensions(many, true, true, 800).width).toBe(20 * CATEGORY_WIDTH);
    });

    it('adds bottom room for each wrapped label line', () => {
      const oneLine = computeChartDimensions([mockData[0]], true, true, 800);
      const twoLines = computeChartDimensions([mockData[2]], true, true, 800);
      expect(twoLines.bottomMargin).toBeGreaterThan(oneLine.bottomMargin);
      expect(twoLines.height - oneLine.height).toBe(twoLines.bottomMargin - oneLine.bottomMargin);
    });
  });

  describe('buildPlotlyChartLayout', () => {
    const dimensions = computeChartDimensions(mockData, true, true, 800);
    const layout = buildPlotlyChartLayout(mockData, dimensions);

    it('returns a grouped bar layout with the computed size', () => {
      expect(layout.barmode).toBe('group');
      expect(layout.width).toBe(800);
      expect(layout.height).toBe(dimensions.height);
      expect(layout.margin).toEqual({
        l: 0, r: 0, t: 10, b: dimensions.bottomMargin,
      });
    });

    it('turns off dragging so touch gestures scroll instead', () => {
      expect(layout.dragmode).toBe(false);
    });

    it('keeps category labels flat so they fit in the bottom margin', () => {
      expect(layout.xaxis.tickangle).toBe(0);
    });

    it('wraps long category names', () => {
      expect(layout.xaxis.tickvals).toEqual(mockData.map((d) => d.category));
      expect(layout.xaxis.ticktext).toContain('Professional<br>Development');
    });

    it('hides the y axis numbers, which the fixed left axis draws instead', () => {
      expect(layout.yaxis.range).toEqual([0, dimensions.yRangeMax]);
      expect(layout.yaxis.showticklabels).toBe(false);
    });
  });

  describe('buildPlotlyLeftAxisLayout', () => {
    const dimensions = computeChartDimensions(mockData, true, true, 800);
    const layout = buildPlotlyLeftAxisLayout(dimensions);

    it('matches the bars chart height, margins and y range so the axes line up', () => {
      const chartLayout = buildPlotlyChartLayout(mockData, dimensions);
      expect(layout.height).toBe(chartLayout.height);
      expect(layout.margin.t).toBe(chartLayout.margin.t);
      expect(layout.margin.b).toBe(chartLayout.margin.b);
      expect(layout.yaxis.range).toEqual(chartLayout.yaxis.range);
    });

    it('is only as wide as the axis', () => {
      expect(layout.width).toBe(LEFT_AXIS_WIDTH);
      expect(layout.xaxis.visible).toBe(false);
    });

    it('labels the left axis "Number of approved reports"', () => {
      expect(layout.yaxis.title.text).toBe('Number of approved reports');
    });
  });
});
