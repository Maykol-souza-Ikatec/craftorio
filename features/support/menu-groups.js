// The sidebar's menu groups (#386: Work, Automation and More, packages/ui-kit/nav-groups.js), for the steps
// that open or read a sidebar entry. More is folded on a fresh workspace, so an entry inside it (Documents,
// Sessions, Usage, the lab screens…) is hidden until its group opens. What the sidebar exposes:
// - data-testid="sidebar-menu": the scrolling menu; each group's title is a button with aria-expanded.
const { expect } = require('@playwright/test');

/** Opens every collapsed group of the sidebar menu (a group's title: a button with aria-expanded="false"). */
async function openMenuGroups(page) {
  const collapsed = page.getByTestId('sidebar-menu').getByRole('button', { expanded: false });
  while (await collapsed.count()) await collapsed.first().click();
  await expect(collapsed).toHaveCount(0);
}

module.exports = { openMenuGroups };
