import path from 'node:path';
import { compileFile } from 'pug';

const render = compileFile(path.resolve(__dirname, '../../../email_templates/tr_details.pug'));

describe('tr_details email partial', () => {
  it('shows the event name and id, without a session line for event emails', () => {
    expect(render({ eventName: 'Health Webinar', displayId: 'R01-PD-26-12345' })).toBe(
      '<p>Event: Health Webinar<br/>Event ID: R01-PD-26-12345</p>'
    );
  });

  it('adds the session name for session emails', () => {
    expect(
      render({ eventName: 'Health Webinar', displayId: 'R01-PD-26-12345', sessionName: 'Day 1' })
    ).toBe('<p>Event: Health Webinar<br/>Event ID: R01-PD-26-12345<br/>Session: Day 1</p>');
  });

  it('shows a very long event name in full and escapes markup', () => {
    const longName = 'Long name '.repeat(60).trim();
    const html = render({ eventName: `${longName} <b>& more</b>`, displayId: 'R01-PD-26-12345' });
    expect(html).toContain(`Event: ${longName} &lt;b&gt;&amp; more&lt;/b&gt;`);
  });
});
