/**
 * «এক চাপে সাইট হালনাগাদ» — asking GitHub to rebuild the site's data files.
 *
 * The console cannot do this itself: a rebuild is a GitHub Actions run, and a
 * run needs a token. A token in the browser would be a token in anyone's hands —
 * the page is public, and its JavaScript is a file anyone can read. So the token
 * lives in one place only, a Worker secret (`GITHUB_SYNC_TOKEN`), and this route
 * is the thin, guarded door to it:
 *
 *   the owner's password, the same address guard and the same limit as every
 *   other owner route, then exactly one request to the GitHub API naming the
 *   workflow and the branch. Nothing about the token is ever sent back — the
 *   answer carries the run's number and link, and nothing else.
 *
 * With no token configured the route says so plainly (`sync_not_configured`)
 * instead of pretending a run started, and the console shows the one line the
 * owner can act on.
 */
import { json, preflight, readJson } from './feedback-common.mjs';
import { samePassword, withinOwnerLimit } from './owner-actions.mjs';

// The public, already-documented workflow the panel runs. Both are fixed here on
// purpose: the browser may not name an arbitrary workflow or branch, or the token
// would become a way to run anything in the repository.
const WORKFLOW = 'build-data.yml';
const REF = 'main';
const REPO = 'Ebrahim-ead/DAWAH-X';

// A dispatch is one API call, so a shorter window than a batch is enough.
const SYNC_SECONDS = 60;

export async function ownerSync(request, env, origin) {
  if (request.method === 'OPTIONS') return preflight(origin, 'POST, OPTIONS');
  if (request.method !== 'POST') return json({ error: 'method' }, 405, origin);

  const ip = request.headers.get('CF-Connecting-IP');
  if (!ip) return json({ error: 'unavailable' }, 403, origin);
  if (typeof env?.ADMIN_PASSWORD !== 'string' || !env.ADMIN_PASSWORD) {
    return json({ error: 'unavailable' }, 503, origin);
  }
  if (!(await withinOwnerLimit(env, ip))) return json({ error: 'rate_limit', retry_after: SYNC_SECONDS }, 429, origin);

  const parsed = await readJson(request, 4096);
  if (parsed.error) return json({ error: parsed.error }, parsed.status, origin);
  if (!(await samePassword(env, parsed.value.password))) return json({ error: 'incorrect' }, 401, origin);

  const token = typeof env.GITHUB_SYNC_TOKEN === 'string' ? env.GITHUB_SYNC_TOKEN.trim() : '';
  if (!token) return json({ error: 'sync_not_configured' }, 503, origin);
  if (typeof fetch !== 'function') return json({ error: 'unavailable' }, 503, origin);

  let response;
  try {
    response = await fetch('https://api.github.com/repos/' + REPO + '/actions/workflows/' + WORKFLOW + '/dispatches', {
      method: 'POST',
      headers: {
        // The token is used here and nowhere else, and is never echoed.
        Authorization: 'Bearer ' + token,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json',
        'User-Agent': 'dawahx-owner-panel',
      },
      body: JSON.stringify({ ref: REF }),
    });
  } catch (_) {
    return json({ error: 'sync_failed' }, 502, origin);
  }

  // 204 is what a successful dispatch answers: the run exists, and its number is
  // not in the body. A 404 means the token cannot see the workflow; a 401/403
  // means the token is wrong or lacks «Actions: write».
  if (response.status === 204) {
    const started = await latestRun(token);
    return json({
      ok: true,
      workflow: WORKFLOW,
      ref: REF,
      run: started || null,
      at: Math.floor(Date.now() / 1000),
    }, 200, origin);
  }
  if (response.status === 401 || response.status === 403) return json({ error: 'sync_denied' }, 403, origin);
  if (response.status === 404) return json({ error: 'sync_missing' }, 404, origin);
  // A second dispatch inside a minute is refused by GitHub with 422.
  if (response.status === 422) return json({ error: 'sync_busy' }, 409, origin);
  return json({ error: 'sync_failed' }, 502, origin);
}

// The run that was just queued: the newest one for this workflow. Best-effort —
// with no answer the panel still says «শুরু হয়েছে» and shows the Actions page.
async function latestRun(token) {
  try {
    const res = await fetch('https://api.github.com/repos/' + REPO + '/actions/workflows/' + WORKFLOW + '/runs?per_page=1', {
      headers: {
        Authorization: 'Bearer ' + token,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'dawahx-owner-panel',
      },
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    const run = data && Array.isArray(data.workflow_runs) ? data.workflow_runs[0] : null;
    if (!run) return null;
    return {
      number: Number(run.run_number) || 0,
      status: String(run.status || ''),
      url: String(run.html_url || ''),
      at: run.created_at ? Math.floor(new Date(run.created_at).getTime() / 1000) : 0,
    };
  } catch (_) {
    return null;
  }
}
