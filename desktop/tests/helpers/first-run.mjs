// Existing desktop scenarios start after the optional first-run setup.
export async function dismissFirstRun(page) {
  const setup = page.locator('#athlete-setup');
  if (await setup.isVisible()) {
    await setup.getByRole('button', { name: 'Skip profile' }).click();
    await page.getByRole('button', { name: 'Skip tour' }).click();
  }
}
