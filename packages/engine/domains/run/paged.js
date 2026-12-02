// @ts-check
// #230: every page of a platform's list route (gh api / glab api), PAGE items a page until a page is not full, at most
// MAX_PAGES pages (GitHub lists at most 3000 files of a PR): one loop for pull-files.js (GitHub's files) and
// pull-gitlab.js (an MR's diffs, commits and discussions). A route with a query keeps it (per_page and page join it).

const MAX_PAGES = 30;
const PAGE = 100;

/**
 * @param {(route: string) => Promise<any>} get one read of a route (rejects on a failed read)
 * @param {string} route
 * @returns {Promise<any[]>}
 */
async function readPages(get, route) {
  const out = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const got = await get(`${route}${route.includes('?') ? '&' : '?'}per_page=${PAGE}&page=${page}`);
    const items = Array.isArray(got) ? got : [];
    out.push(...items);
    if (items.length < PAGE) break;
  }
  return out;
}

module.exports = {
  MAX_PAGES,
  PAGE,
  readPages,
};
