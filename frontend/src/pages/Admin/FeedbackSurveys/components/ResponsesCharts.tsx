import { Grid } from '@trussworks/react-uswds';
import moment from 'moment';
import React, { useMemo, useRef } from 'react';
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
          <MediaCaptureButton
            reference={byMonthRef}
            buttonText="Save screenshot"
            id="feedback-surveys-save-screenshot-response-by-month"
            className="margin-bottom-1 no-print"
            title="feedback-response-by-month"
          />
          <LineGraph
            data={byMonthData}
            hasData={byMonth.length > 0}
            xAxisTitle="Month"
            yAxisTitle="Count"
            legendConfig={LEGEND_CONFIG}
            widgetRef={byMonthRef}
            showTabularData={false}
          />
        </Grid>
      </Grid>
    </section>
  );
}
