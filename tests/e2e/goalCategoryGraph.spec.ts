import { expect, type Page, test } from '@playwright/test';

// Enough categories that the graph is wider than its scrolling area.
const goalCategoryData = Array.from({ length: 15 }, (_, i) => {
  const activityReportCount = 30 - i;
  const sessionReportCount = i % 4;
  return {
    category: `Goal category ${i + 1}`,
    activityReportCount,
    sessionReportCount,
    total: activityReportCount + sessionReportCount,
  };
});

// Sends a one finger swipe through the browser's touch input, so the page
// gets real touch events and does its own native scrolling.
const swipe = async (page: Page, from: { x: number; y: number }, to: { x: number; y: number }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
  const steps = 10;
  for (let i = 1; i <= steps; i += 1) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [
        {
          x: from.x + ((to.x - from.x) * i) / steps,
          y: from.y + ((to.y - from.y) * i) / steps,
        },
      ],
    });
    await page.waitForTimeout(16);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
};

test.describe('Approved reports by goal category graph', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 768, height: 1024 } });

  test('touch gestures over the bars scroll the graph and the page', async ({ page }) => {
    await page.route('**/api/widgets/approvedARAndTRByGoalCategory**', (route) =>
      route.fulfill({ json: goalCategoryData })
    );

    await page.goto('/recipient-tta-records/9/region/1/tta-history');

    const scrollRegion = page.getByTestId('goal-category-scroll');
    await expect(scrollRegion.locator('.main-svg').first()).toBeVisible();

    // Put the graph near the top of the screen, with room to scroll the page further.
    await scrollRegion.evaluate((el) => {
      window.scrollTo(0, window.scrollY + el.getBoundingClientRect().top - 100);
    });
    const box = await scrollRegion.boundingBox();
    if (!box) throw new Error('The graph has no size');

    // Start each swipe over the bars, where Plotly listens for touches.
    const start = { x: box.x + box.width / 2, y: box.y + 200 };

    await swipe(page, start, { x: start.x - 150, y: start.y });
    await expect.poll(() => scrollRegion.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);

    const pageScrollBefore = await page.evaluate(() => window.scrollY);
    await swipe(page, start, { x: start.x, y: start.y - 150 });
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(pageScrollBefore);
  });
});
