import path from 'node:path';
import * as cheerio from 'cheerio';
import Email from 'email-templates';

// Renders a real template through email-templates -> juice -> cheerio -> css-select -> domutils.
// domutils is resolved to a patched 4.x release (see .yarn/patches), so this guards the helpers
// that cheerio-select and css-select still expect it to export.
describe('email rendering', () => {
  const render = async () => {
    const email = new Email({
      message: { from: 'from@test.gov' },
      send: false,
      preview: false,
      htmlToText: { wordwrap: 120 },
      transport: { jsonTransport: true },
    });

    return email.renderAll(
      path.resolve(process.cwd(), 'email_templates', 'changes_requested_by_manager'),
      {
        managerName: 'Mock Manager',
        displayId: 'AR-04-1235',
        comments: '<p>Café &amp; snacks</p>',
        reportPath: 'https://test.gov/reports/1?a=1&b=2',
      }
    );
  };

  it('renders the html, text and subject', async () => {
    const { html, text, subject } = await render();
    const $ = cheerio.load(html as string);

    expect(subject).toContain('AR-04-1235');
    expect($('blockquote > p').text()).toBe('Café & snacks');
    expect($('a[href^="https://test.gov"]').attr('href')).toBe(
      'https://test.gov/reports/1?a=1&b=2'
    );
    expect($('p:contains("requested changes")').text()).toContain('Mock Manager');
    expect(text).toContain('Mock Manager requested changes to report AR-04-1235.');
  });
});
