import { Grid } from '@trussworks/react-uswds';
import moment from 'moment';
import React, { useMemo, useRef } from 'react';
import MediaCaptureButton from '../../../../components/MediaCaptureButton';
import LineGraphWidget from '../../../../widgets/LineGraphWidget';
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
    // LineGraphWidget prefixes table headings with a month value; the labels are already in x
    const month = x.map(() => false);
    return [
      { id: 'yes', name: 'Yes', trace: 'circle', x, month, y: byMonth.map(({ yes }) => yes) },
      { id: 'no', name: 'No', trace: 'square', x, month, y: byMonth.map(({ no }) => no) },
    ];
  }, [byMonth]);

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
          {/* Includes the "Display table" view of the monthly counts */}
          <LineGraphWidget
            title="Yes and No responses by month"
            exportName="feedback-response-by-month"
            data={byMonthData}
            xAxisTitle="Month"
            yAxisTitle="Count"
            legendConfig={LEGEND_CONFIG}
            tableTitle="Yes and No responses by month"
            tableFirstHeading="Response"
            tableCaption="Yes and No feedback survey responses by month"
          />
        </Grid>
      </Grid>
    </section>
  );
}
