import { Button, Grid } from '@trussworks/react-uswds';
import moment from 'moment';
import React, { useMemo, useRef, useState } from 'react';
import MediaCaptureButton from '../../../../components/MediaCaptureButton';
import LineGraph from '../../../../widgets/LineGraph';
import VBarGraph from '../../../../widgets/VBarGraph';
import type { FeedbackResponseSummary } from '../types';

interface ResponsesChartsProps {
  summary: FeedbackResponseSummary;
}

const LEGEND_CONFIG = [
  { label: 'Yes', id: 'feedback-yes-checkbox', selected: true, shape: 'circle', traceId: 'yes' },
  { label: 'No', id: 'feedback-no-checkbox', selected: true, shape: 'square', traceId: 'no' },
];

export default function ResponsesCharts({ summary }: ResponsesChartsProps) {
  const totalsRef = useRef<HTMLDivElement>(null);
  const byMonthRef = useRef<HTMLDivElement>(null);
  // Screen reader users get the monthly numbers as a table instead of the chart
  const [showByMonthTable, setShowByMonthTable] = useState(false);
  const { totals, byMonth } = summary;

  const totalsData = useMemo(
    () => [
      { name: 'Yes', count: totals.yes },
      { name: 'No', count: totals.no },
    ],
    [totals]
  );

  const byMonthData = useMemo(() => {
    const x = byMonth.map(({ month }) => moment(month, 'YYYY-MM').format('MMM YYYY'));
    return [
      { id: 'yes', name: 'Yes', trace: 'circle', x, y: byMonth.map(({ yes }) => yes) },
      { id: 'no', name: 'No', trace: 'square', x, y: byMonth.map(({ no }) => no) },
    ];
  }, [byMonth]);

  const byMonthTable = useMemo(
    () => ({
      title: 'Yes and No responses by month',
      caption: 'Yes and No feedback survey responses by month',
      firstHeading: 'Month',
      headings: ['Yes', 'No'],
      enableCheckboxes: false,
      enableSorting: false,
      showTotalColumn: false,
      footer: { showFooter: false },
      data: byMonth.map(({ month, yes, no }) => ({
        heading: moment(month, 'YYYY-MM').format('MMM YYYY'),
        data: [
          { title: 'Yes', value: yes },
          { title: 'No', value: no },
        ],
      })),
    }),
    [byMonth]
  );

  return (
    <section aria-label="Feedback survey charts" className="margin-bottom-4 feedback-surveys__page-break">
      <h2 className="margin-top-0">Feedback trends</h2>
      <Grid row gap>
        <Grid desktop={{ col: 6 }} col={12}>
          <h3 className="margin-top-0">Yes and No responses</h3>
          <MediaCaptureButton
            reference={totalsRef}
            buttonText="Save screenshot"
            id="feedback-surveys-save-screenshot-response-summary"
            className="margin-bottom-1 no-print"
            title="feedback-response-summary"
          />
          <div ref={totalsRef}>
            <VBarGraph data={totalsData} xAxisLabel="Response" yAxisLabel="Count" widgetRef={totalsRef} />
          </div>
        </Grid>
        <Grid desktop={{ col: 6 }} col={12}>
          <h3 className="margin-top-0">Yes and No responses by month</h3>
          <div className="display-flex flex-align-center margin-bottom-1 no-print">
            <Button
              type="button"
              unstyled
              className="margin-right-3"
              onClick={() => setShowByMonthTable(!showByMonthTable)}
            >
              {showByMonthTable ? 'Display graph' : 'Display table'}
            </Button>
            {!showByMonthTable && (
              <MediaCaptureButton
                reference={byMonthRef}
                buttonText="Save screenshot"
                id="feedback-surveys-save-screenshot-response-by-month"
                className="margin-0"
                title="feedback-response-by-month"
              />
            )}
          </div>
          <LineGraph
            data={byMonthData}
            hasData={byMonth.length > 0}
            xAxisTitle="Month"
            yAxisTitle="Count"
            legendConfig={LEGEND_CONFIG}
            widgetRef={byMonthRef}
            showTabularData={showByMonthTable}
            tableConfig={byMonthTable}
          />
        </Grid>
      </Grid>
    </section>
  );
}
