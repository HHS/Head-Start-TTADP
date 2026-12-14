import { Button, Table } from '@trussworks/react-uswds';
import React, { useEffect, useRef, useState } from 'react';

const zones = ['overview', 'trends', 'resources'] as const;
const thresholds = [25, 50, 75, 100] as const;
type Zone = (typeof zones)[number];
type Totals = Record<Zone | 'views' | `reach${(typeof thresholds)[number]}`, number>;

function Results({ totals }: { totals: Totals }) {
  const peak = Math.max(1, ...zones.map((zone) => totals[zone]));
  return (
    <>
      <h2>Submitted views: {totals.views}</h2>
      <p>Darker zones received more clicks. Scroll reach is a share of submitted views.</p>
      <div aria-hidden="true" className="maxw-tablet">
        {zones.map((zone) => (
          <div
            key={zone}
            className={`padding-3 margin-bottom-1 ${totals[zone] === 0 ? 'bg-base-lightest' : totals[zone] / peak > 0.5 ? 'bg-primary-dark text-white' : 'bg-primary-lighter'}`}
          >
            {zone}: {totals[zone]}
          </div>
        ))}
      </div>
      <Table bordered caption="Aggregate dashboard activity">
        <thead>
          <tr>
            <th scope="col">Measure</th>
            <th scope="col">Count</th>
            <th scope="col">Reach</th>
          </tr>
        </thead>
        <tbody>
          {zones.map((zone) => (
            <tr key={zone}>
              <th scope="row">{zone} clicks</th>
              <td>{totals[zone]}</td>
              <td>N/A</td>
            </tr>
          ))}
          {thresholds.map((level) => {
            const count = totals[`reach${level}`];
            return (
              <tr key={level}>
                <th scope="row">Scrolled {level}%</th>
                <td>{count}</td>
                <td>{totals.views ? `${Math.round((100 * count) / totals.views)}%` : 'N/A'}</td>
              </tr>
            );
          })}
        </tbody>
      </Table>
    </>
  );
}

export default function HeatmapDemo({ admin }: { admin: boolean }) {
  const view = useRef({ overview: 0, trends: 0, resources: 0, depth: 0 });
  const controller = useRef(new AbortController());
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState(false);
  const [totals, setTotals] = useState<Totals>();

  useEffect(() => {
    const current = controller.current;
    return () => current.abort();
  }, []);

  async function request(submit: boolean) {
    const { signal } = controller.current;
    setBusy(true);
    setError(false);
    try {
      const response = await fetch('/api/heatmap-demo', {
        mode: 'same-origin',
        referrerPolicy: 'no-referrer',
        signal,
        ...(submit && {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(view.current),
        }),
      });
      if (!response.ok || (submit && response.status !== 204)) throw new Error();
      if (submit) setSubmitted(true);
      else setTotals(await response.json());
    } catch {
      if (!signal.aborted) setError(true);
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  return (
    <>
      <h1>Synthetic dashboard</h1>
      <p>
        Click the sample cards and scroll inside the panel. Submit once to share only click counts
        (up to 100 per card) and the furthest quarter of scroll travel reached. Leave without
        submitting to discard this view.
      </p>
      <section
        aria-label="Sample dashboard"
        className="maxw-tablet overflow-y-auto border padding-2"
        style={{ height: '40vh' }}
        onScroll={({ currentTarget }) => {
          if (busy || submitted) return;
          const distance = currentTarget.scrollHeight - currentTarget.clientHeight;
          if (distance <= 0) return;
          for (const level of thresholds) {
            if (currentTarget.scrollTop >= (distance * level) / 100 - (level === 100 ? 1 : 0)) {
              view.current.depth = Math.max(view.current.depth, level);
            }
          }
        }}
      >
        {zones.map((zone) => (
          <Button
            key={zone}
            type="button"
            outline
            disabled={busy || submitted}
            className="width-full margin-bottom-2"
            style={{ minHeight: '35vh' }}
            onClick={() => {
              view.current[zone] = Math.min(100, view.current[zone] + 1);
            }}
          >
            Sample {zone}
          </Button>
        ))}
      </section>
      <Button type="button" disabled={busy || submitted} onClick={() => request(true)}>
        Submit view
      </Button>
      {admin && (
        <Button type="button" disabled={busy} onClick={() => request(false)}>
          Refresh totals
        </Button>
      )}
      {submitted && <p role="status">View submitted. Reload to start another view.</p>}
      {error && <p role="alert">Demo request failed. Check local settings and sign-in.</p>}
      {admin && totals && <Results totals={totals} />}
    </>
  );
}
