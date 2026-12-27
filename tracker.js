(function() {
    // 1. READ THE OPEN PROFILE, THEN CLEAR THE ORIGINAL INSTAGRAM PAGE
    // First path segment only, so /user/followers/ also works.
    const firstSegment = path => path.split('/').filter(Boolean)[0];
    const getProfileName = () => firstSegment(window.location.pathname);

    // The page of a profile names its numeric id, which the followers and following lists need.
    function findProfileId(html) {
        const match = html.match(/profilePage_(\d+)/) || html.match(/"profile_id":"(\d+)"/);
        return match ? match[1] : '';
    }

    // Reads a total such as "1,234 followers" or "1.234 follower" from the profile header.
    // Shortened totals ("34.7K", "34,7 mila") carry the exact number in a title attribute.
    function readTotal(labels) {
        const pattern = new RegExp(`^(\\d[\\d.,\\s]*)(\\D*?)\\s*(?:${labels})$`, 'i');
        for (const node of document.querySelectorAll('a, li, span, div, button')) {
            const match = node.textContent.trim().match(pattern);
            if (!match) continue;
            const titled = node.matches('[title]') ? node : node.querySelector('[title]');
            const exact = titled ? titled.title : match[2] === '' ? match[1] : '';
            const digits = exact.replace(/\D/g, '');
            if (digits) return Number(digits);
        }
        return null;
    }

    function readOpenProfile() {
        // After moving around inside Instagram the page source still names the profile
        // opened first, so its id is used only if the page was loaded on this profile.
        const [navigation] = performance.getEntriesByType('navigation');
        const isLoadedHere = Boolean(navigation) && firstSegment(new URL(navigation.name).pathname) === getProfileName();
        return {
            username: getProfileName(),
            userId: isLoadedHere ? findProfileId(document.documentElement.innerHTML) : '',
            totals: { followers: readTotal('followers?'), following: readTotal('following|(?:profili )?seguiti') }
        };
    }

    // If the script is pasted again the profile is no longer on the page: reuse what was read before.
    const openProfile = document.getElementById('app-container') && window.igTrackerProfile || readOpenProfile();
    window.igTrackerProfile = openProfile;

    window.stop();
    document.body.innerHTML = '';
    document.querySelectorAll('style, link[rel="stylesheet"]').forEach(el => el.remove());

    // 2. CONSTANTS
    const API = 'https://www.instagram.com/api/v1';
    const PAGE_SIZE = 50;
    const MAX_PASSES = 8;
    const PASS_PAUSE_MS = 4000;
    // Seconds to wait each time Instagram asks to slow down, before stopping.
    const RATE_LIMIT_PAUSES = [15, 30, 60, 120, 240];

    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
    // Random 1.5s - 2.5s pause between two requests.
    const pace = () => sleep(1500 + Math.random() * 1000);
    // New options for every request: the page can wrap fetch and change the object it gets.
    const request = url => fetch(url, { headers: { 'X-IG-App-ID': '936619743392459' } });

    // 3. INJECT CUSTOM STYLES (light or dark, following the system setting)
    const style = document.createElement('style');
    style.textContent = `
        :root {
            color-scheme: light dark;
            --bg: #f3f6f8; --surface: #ffffff; --ink: #10202b; --muted: #526470; --line: #d5dfe5;
            --accent: #0077c8; --accent-hover: #0067ae; --on-accent: #ffffff;
            --gone: #c2410c; --new: #0077c8; --same: #b4c1ca;
            --warn-bg: #fff4dc; --warn-ink: #6b4300; --error-bg: #fdeae6; --error-ink: #8f2411;
        }
        @media (prefers-color-scheme: dark) {
            :root {
                --bg: #0d151b; --surface: #141f27; --ink: #e6eef3; --muted: #9aacb8; --line: #2a3b46;
                --accent: #4db5f2; --accent-hover: #7ac8f6; --on-accent: #06202f;
                --gone: #e0703a; --new: #2b8fd6; --same: #4b5f6c;
                --warn-bg: #33280f; --warn-ink: #f5d58a; --error-bg: #3a1c16; --error-ink: #ffb9a8;
            }
        }
        html, body { margin: 0; padding: 0; height: 100%; background: var(--bg); }
        #app-container { display: flex; flex-direction: column; height: 100vh; background: var(--bg); color: var(--ink); font: 15px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
        #app-container * { box-sizing: border-box; }
        #app-container [hidden] { display: none !important; }

        #topbar { display: flex; flex-wrap: wrap; align-items: center; gap: 0 32px; padding: 0 24px; background: var(--surface); border-bottom: 1px solid var(--line); }
        #topbar h1 { margin: 0; padding: 14px 0; font-size: 17px; font-weight: 700; letter-spacing: -0.2px; }
        #topbar h1 span { margin-left: 8px; font-weight: 400; color: var(--muted); }
        #topbar nav { display: flex; gap: 24px; }
        .menu-btn { padding: 14px 0 12px; border: 0; border-bottom: 2px solid transparent; background: none; color: var(--muted); font: inherit; white-space: nowrap; cursor: pointer; }
        .menu-btn:hover { color: var(--ink); }
        .menu-btn.active { color: var(--ink); font-weight: 600; border-bottom-color: var(--accent); }

        #main-content { flex: 1; overflow-y: auto; padding: 40px 24px 64px; }
        .view { max-width: 840px; margin: 0 auto; }
        .view h2 { margin: 0 0 4px; font-size: 26px; line-height: 1.25; font-weight: 700; letter-spacing: -0.4px; }
        .view h3 { margin: 0; font-size: 15px; font-weight: 600; }
        .view p { margin: 0; }
        .muted { color: var(--muted); }
        .intro { max-width: 62ch; margin-bottom: 24px !important; color: var(--muted); }

        #app-container textarea, .user-list { display: block; width: 100%; margin: 0; padding: 12px 14px; background: var(--surface); color: var(--ink); border: 1px solid var(--line); border-radius: 6px; font: 13px/1.7 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
        #app-container textarea { height: 160px; resize: vertical; }
        #app-container textarea[readonly] { height: 320px; }
        #app-container textarea::placeholder { color: var(--muted); opacity: 1; }
        .hint { max-width: 62ch; margin-top: 12px !important; font-size: 14px; }

        .actions { display: flex; flex-wrap: wrap; gap: 12px; }
        .action-btn { min-height: 42px; padding: 0 20px; border: 1px solid var(--accent); border-radius: 6px; background: var(--accent); color: var(--on-accent); font: inherit; font-weight: 600; cursor: pointer; }
        .action-btn:hover { background: var(--accent-hover); border-color: var(--accent-hover); }
        .action-btn.secondary { min-height: 34px; padding: 0 14px; background: transparent; border-color: var(--line); color: var(--ink); font-size: 14px; }
        .action-btn.secondary:hover { border-color: var(--muted); }
        .action-btn:disabled { opacity: 0.5; cursor: not-allowed; }
        #app-container :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

        .results { margin-top: 32px; }
        .results:empty { display: none; }
        .count { font-size: 32px; line-height: 1.2; font-weight: 700; letter-spacing: -0.6px; }
        .count small { margin-left: 6px; font-size: 15px; font-weight: 400; letter-spacing: 0; color: var(--muted); }
        .track { height: 6px; margin: 12px 0; border-radius: 3px; background: var(--line); overflow: hidden; }
        .track div { width: 0; height: 100%; border-radius: 3px; background: var(--accent); transition: width 0.3s ease; }
        .notice { margin: 16px 0 !important; padding: 10px 14px; border-radius: 6px; background: var(--warn-bg); color: var(--warn-ink); }
        .notice.error { background: var(--error-bg); color: var(--error-ink); }
        .list-head label { font-weight: 600; }
        .list-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 34px; margin: 20px 0 8px; }

        .strip { display: flex; gap: 2px; height: 14px; margin: 16px 0 20px; border-radius: 4px; overflow: hidden; }
        .strip div { min-width: 4px; flex-basis: 0; }
        .figures { display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px; }
        .figures dt { display: flex; align-items: baseline; gap: 8px; color: var(--muted); }
        .figures dt::before { content: ""; flex: none; width: 10px; height: 10px; border-radius: 2px; background: var(--mark); }
        .figures dd { margin: 0; font-size: 32px; line-height: 1.3; font-weight: 700; letter-spacing: -0.6px; }
        .figures, .figures dt { margin: 0; }
        .columns { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-top: 12px; }
        .columns > div { min-width: 0; }
        .user-list { max-height: 320px; overflow-y: auto; white-space: pre-wrap; overflow-wrap: anywhere; }

        @media (max-width: 640px) {
            #topbar { padding: 0 16px; }
            #topbar h1 { padding-bottom: 0; }
            #topbar nav { width: 100%; gap: 14px; overflow-x: auto; }
            .menu-btn { font-size: 13px; }
            #main-content { padding: 28px 16px 48px; }
            .columns { grid-template-columns: 1fr; gap: 0; }
            .figures { gap: 12px; }
            .figures dt { font-size: 13px; line-height: 1.3; }
            .figures dd { font-size: 26px; }
        }
        @media (prefers-reduced-motion: reduce) { .track div { transition: none; } }
    `;
    document.head.appendChild(style);

    // 4. CREATE APP INTERFACE
    // All views stay in the page and are only shown or hidden, so changing tab
    // never loses a running extraction, its results or a pasted list.
    document.body.innerHTML = `
        <div id="app-container">
            <header id="topbar">
                <h1>IG Tracker<span id="profile-name" translate="no"></span></h1>
                <nav>
                    <button class="menu-btn" id="nav-followers" data-view="view-followers">Extract Followers</button>
                    <button class="menu-btn" id="nav-following" data-view="view-following">Extract Following</button>
                    <button class="menu-btn" id="nav-compare" data-view="view-compare">Compare Lists</button>
                </nav>
            </header>
            <main id="main-content">
                <section class="view" id="view-followers">
                    <h2>Extract Followers</h2>
                    <p class="intro">Extract the full list of users following this profile.</p>
                    <div class="actions"><button class="action-btn" id="btn-start-followers">Start Extraction</button></div>
                    <div class="results" id="followers-results"></div>
                </section>
                <section class="view" id="view-following" hidden>
                    <h2>Extract Following</h2>
                    <p class="intro">Extract the full list of users this profile is following.</p>
                    <div class="actions"><button class="action-btn" id="btn-start-following">Start Extraction</button></div>
                    <div class="results" id="following-results"></div>
                </section>
                <section class="view" id="view-compare" hidden>
                    <h2>Compare Lists</h2>
                    <p class="intro">Paste a list you saved earlier, or load it from a file, then choose what to compare it with.</p>
                    <div class="list-head">
                        <label for="old-list">Old list</label>
                        <button class="action-btn secondary" id="btn-load-old">Load File</button>
                    </div>
                    <textarea id="old-list" spellcheck="false" placeholder="mario.rossi&#10;luca_bianchi&#10;giulia99"></textarea>
                    <div class="actions" style="margin-top: 16px;">
                        <button class="action-btn" id="btn-run-compare-followers">Compare with Followers</button>
                        <button class="action-btn" id="btn-run-compare-following">Compare with Following</button>
                        <button class="action-btn" id="btn-run-compare-file">Compare with File</button>
                    </div>
                    <p class="hint muted">Followers and Following are extracted from Instagram now. The files of an Instagram export (followers_1, following) hold the full list, whatever its size.</p>
                    <div class="results" id="compare-results"></div>
                </section>
            </main>
        </div>
    `;

    const $ = id => document.getElementById(id);
    const runButtons = ['btn-start-followers', 'btn-start-following', 'btn-run-compare-followers', 'btn-run-compare-following', 'btn-run-compare-file'].map($);

    if (getProfileName()) $('profile-name').textContent = '@' + getProfileName();

    // 5. DOM HELPERS
    // Usernames and messages always go through textContent, never through HTML.
    // Username lists are marked translate: false so that a browser translating the page leaves them alone.
    function el(tag, props, ...children) {
        const node = Object.assign(document.createElement(tag), props);
        node.append(...children);
        return node;
    }

    function notice(text, isError) {
        return el('p', { className: isError ? 'notice error' : 'notice', textContent: text });
    }

    function copyButton(id, text) {
        const button = el('button', { id, className: 'action-btn secondary', textContent: 'Copy List' });
        let resetTimer;
        button.onclick = async () => {
            try {
                await navigator.clipboard.writeText(text);
                button.textContent = '✓ Copied!';
            } catch (err) {
                button.textContent = 'Copy failed, try again';
            }
            clearTimeout(resetTimer);
            resetTimer = setTimeout(() => { button.textContent = 'Copy List'; }, 2000);
        };
        return button;
    }

    // Shows the live counter in `container` and returns the function that updates it.
    function createProgress(container) {
        const number = el('span', { textContent: '0' });
        const total = el('small', { textContent: 'unique accounts' });
        const bar = el('div');
        const status = el('p', { className: 'muted', textContent: 'Reading profile...' });
        status.setAttribute('role', 'status');
        container.replaceChildren(
            el('div', { className: 'count' }, number, total),
            el('div', { className: 'track' }, bar),
            status
        );
        return ({ size, expected, message }) => {
            number.textContent = size;
            const hasTotal = expected !== Infinity;
            total.textContent = hasTotal ? `of ${expected} accounts` : 'accounts found';
            bar.parentNode.hidden = !hasTotal;
            bar.style.width = (expected ? Math.min(100, size / expected * 100) : 0) + '%';
            status.textContent = message;
        };
    }

    // 6. MULTI-PASS EXTRACTION ENGINE
    // Extractions stopped halfway, by list type. Starting the same one again
    // continues from the page where it stopped and keeps the names already found.
    const unfinished = {};

    // Finds the profile id and its total, then prepares a new extraction. The open page is
    // the first source, because Instagram has retired the profile API for many accounts.
    async function startRun(type, username) {
        const isOpenProfile = openProfile.username === username;
        let userId = isOpenProfile ? openProfile.userId : '';
        let expected = isOpenProfile ? openProfile.totals[type] : null;
        const answers = [];

        if (!userId) {
            const page = await fetch(`https://www.instagram.com/${username}/`, { headers: { Accept: 'text/html' } });
            userId = page.ok ? findProfileId(await page.text()) : '';
            answers.push(`page ${page.status}`);
        }

        if (!userId || expected === null) {
            const response = await request(`${API}/users/web_profile_info/?username=${username}`);
            const profile = response.ok ? await response.json().catch(() => null) : null;
            const user = profile && profile.data && profile.data.user;
            answers.push(`API ${response.status}`);
            if (user) {
                // This cookie holds the id of the logged-in account, which can always read its own lists.
                const viewerId = (document.cookie.match(/ds_user_id=(\d+)/) || [])[1];
                if (user.is_private && !user.followed_by_viewer && user.id !== viewerId) {
                    throw new Error("This account is private and you don't follow it, so its list can't be accessed.");
                }
                userId = user.id;
                expected = (type === 'followers' ? user.edge_followed_by : user.edge_follow).count;
            }
        }

        if (!userId) {
            throw new Error(`Could not read the profile of @${username} (${answers.join(', ')}). Check that you are logged in to Instagram, reload the profile page and run the script again.`);
        }
        // Without a total the passes go on until one finds nobody new.
        if (expected === null) expected = Infinity;
        return { username, userId, expected, found: new Set(), pass: 1, sizeBeforePass: 0, maxId: '' };
    }

    async function extractUsers(type, onProgress) {
        const username = getProfileName();
        if (!username) throw new Error('You are not on a user profile page.');

        const saved = unfinished[type];
        const canContinue = Boolean(saved) && saved.username === username;
        const run = canContinue ? saved : await startRun(type, username);
        const { found, expected } = run;

        const startedAt = Date.now();
        const sizeAtStart = found.size;
        let pagesRead = 0;
        let rateLimitHits = 0;
        let stopReason = '';

        const report = message => onProgress({ size: found.size, expected, message });
        const timeLeft = () => {
            if (run.pass > 1 || pagesRead < 3) return '';
            const msPerName = (Date.now() - startedAt) / (found.size - sizeAtStart);
            const minutes = Math.round(msPerName * (expected - found.size) / 60000);
            return Number.isFinite(minutes) && minutes > 1 ? ` About ${minutes} minutes left, keep this tab open.` : '';
        };

        report(canContinue ? 'Continuing from where it stopped...' : 'Starting pass 1...');

        let finished = found.size >= expected;
        while (!finished) {
            const url = `${API}/friendships/${run.userId}/${type}/?count=${PAGE_SIZE}${run.maxId ? '&max_id=' + encodeURIComponent(run.maxId) : ''}`;

            let response;
            let data;
            try {
                response = await request(url);
                if (response.ok) data = await response.json();
            } catch (err) {
                stopReason = `No valid answer from Instagram (${err.message}).`;
                break;
            }

            if (response.status === 429) {
                if (rateLimitHits === RATE_LIMIT_PAUSES.length) {
                    stopReason = 'Instagram keeps asking to slow down.';
                    break;
                }
                const seconds = RATE_LIMIT_PAUSES[rateLimitHits++];
                report(`Instagram asked to slow down (${rateLimitHits}/${RATE_LIMIT_PAUSES.length}). Pausing ${seconds} seconds...`);
                await sleep(seconds * 1000);
                continue;
            }
            if (!response.ok) {
                const body = await response.json().catch(() => null);
                const detail = body && body.message ? ` ("${body.message}")` : '';
                stopReason = `Instagram refused the list with error ${response.status}${detail}.`;
                // If a saved position is refused straight away it has expired: next time restart
                // from the first page, still keeping the names.
                if (pagesRead === 0) run.maxId = '';
                break;
            }

            rateLimitHits = 0;
            pagesRead++;
            for (const u of data.users || []) {
                if (u && u.username) found.add(u.username.trim().toLowerCase());
            }

            run.maxId = data.next_max_id || '';
            if (run.maxId) {
                report(`Pass ${run.pass}: fetching next batch...${timeLeft()}`);
                await pace();
                continue;
            }

            // End of a pass. Stop when done, out of passes, or when it found nobody new.
            finished = found.size >= expected || found.size === run.sizeBeforePass || run.pass === MAX_PASSES;
            if (!finished) {
                report(`Pass ${run.pass} ended early: Instagram truncated the results. Pausing before the next pass...`);
                run.pass++;
                run.sizeBeforePass = found.size;
                await pace();
                await sleep(PASS_PAUSE_MS);
            }
        }

        if (stopReason && found.size === 0) throw new Error(`${stopReason} Wait a while and try again.`);

        const complete = found.size >= expected;
        unfinished[type] = stopReason && !complete ? run : null;
        return { users: found, expected, complete, stopReason };
    }

    function describePartial({ users, expected, stopReason }) {
        if (expected === Infinity && !stopReason) {
            return `${users.size} accounts found. The total of the profile could not be read, so the list may not be complete. To check it, reload the profile page, wait until the followers number is visible and run the script again.`;
        }
        const reason = stopReason
            ? `${stopReason} Wait a while, then press the same button: it continues from here.`
            : 'Instagram did not send the other accounts. The full list is in the Instagram export of the profile owner, which Compare Lists can load.';
        return `Partial extraction: ${users.size}${expected === Infinity ? '' : ` of ${expected}`}. ${reason}`;
    }

    // Runs one job at a time: two extractions together would double the request rate.
    async function runJob(button, container, job) {
        const label = button.textContent;
        runButtons.forEach(b => { b.disabled = true; });
        button.textContent = 'Extraction in progress...';
        try {
            await job(createProgress(container));
        } catch (err) {
            container.append(notice('Error: ' + err.message, true));
        } finally {
            button.textContent = label;
            runButtons.forEach(b => { b.disabled = false; });
            ['followers', 'following'].forEach(type => {
                $(`btn-start-${type}`).textContent = unfinished[type] ? 'Continue Extraction' : 'Start Extraction';
            });
        }
    }

    // 7. EXTRACT FOLLOWERS / FOLLOWING
    function runExtraction(type) {
        const container = $(`${type}-results`);
        return runJob($(`btn-start-${type}`), container, async onProgress => {
            const result = await extractUsers(type, onProgress);
            const text = Array.from(result.users).join('\n');
            const list = el('textarea', { id: `extracted-${type}`, readOnly: true, value: text });
            list.setAttribute('aria-label', 'Extracted usernames');

            container.replaceChildren(
                el('div', { className: 'count' }, String(result.users.size), el('small', { textContent: 'unique accounts' })),
                result.complete
                    ? el('p', { className: 'muted', textContent: '✓ Extraction complete.' })
                    : notice(describePartial(result)),
                el('div', { className: 'list-head' }, el('h3', { textContent: 'Usernames' }), copyButton(`btn-copy-${type}`, text)),
                list
            );
        });
    }

    // 8. COMPARISON LOGIC
    function renderComparison(container, title, oldSet, result) {
        const gone = Array.from(oldSet).filter(name => !result.users.has(name));
        const added = Array.from(result.users).filter(name => !oldSet.has(name));
        const groups = [
            { label: 'No longer present', count: gone.length, color: 'var(--gone)' },
            { label: 'Unchanged', count: oldSet.size - gone.length, color: 'var(--same)' },
            { label: 'New users', count: added.length, color: 'var(--new)' }
        ];

        const strip = el('div', { className: 'strip' });
        const figures = el('dl', { className: 'figures' });
        strip.setAttribute('aria-hidden', 'true');
        for (const { label, count, color } of groups) {
            if (count > 0) {
                const segment = el('div', { title: `${label}: ${count}` });
                segment.style.background = color;
                segment.style.flexGrow = count;
                strip.append(segment);
            }
            const term = el('dt', { textContent: label });
            term.style.setProperty('--mark', color);
            figures.append(el('div', {}, term, el('dd', { textContent: count })));
        }

        const column = (heading, names, emptyText, buttonId) => {
            const head = el('div', { className: 'list-head' }, el('h3', { textContent: heading }));
            if (names.length === 0) return el('div', {}, head, el('p', { className: 'muted', textContent: emptyText }));
            const text = names.join('\n');
            head.append(copyButton(buttonId, text));
            return el('div', {}, head, el('div', { className: 'user-list', tabIndex: 0, translate: false, textContent: text }));
        };

        container.replaceChildren(
            el('h3', { textContent: `Comparison with ${title}` }),
            el('p', { className: 'muted', textContent: `Old list: ${oldSet.size} accounts. Current list: ${result.users.size} accounts.` })
        );
        // An incomplete current list produces false positives among the missing users.
        if (!result.complete) {
            container.append(notice(`${describePartial(result)} Some users in "No longer present" may be false positives.`));
        }
        container.append(
            strip,
            figures,
            el('div', { className: 'columns' },
                column('No longer present', gone, 'No users lost.', 'btn-copy-lost'),
                column('New users', added, 'No new users.', 'btn-copy-gained'))
        );
    }

    // Reads usernames from an Instagram export (JSON or HTML) or from a plain list.
    // An export names every account with a link to its profile, in all its versions.
    function parseUsernames(text) {
        const links = Array.from(text.matchAll(/instagram\.com\\?\/(?:_u\\?\/)?([\w.]+)/gi), match => match[1]);
        // JSON or HTML without profile links holds no names, so it is not read as a plain list.
        const isExport = links.length > 0 || /^\s*[[{<]/.test(text);
        const names = isExport ? links : text.split(/[\s,]+/).filter(Boolean);
        return new Set(names.map(name => name.toLowerCase()));
    }

    // Opens the file picker. Large exports are split in several files, so more than one can be chosen.
    function pickList(onList) {
        const input = el('input', { type: 'file', multiple: true, accept: '.json,.html,.txt,.csv' });
        input.onchange = async () => {
            const files = Array.from(input.files);
            const texts = await Promise.all(files.map(file => file.text()));
            const names = new Set(texts.flatMap(text => Array.from(parseUsernames(text))));
            const fileNames = files.map(file => file.name).join(', ');
            if (names.size === 0) {
                $('compare-results').replaceChildren(notice(`No usernames found in ${fileNames}.`, true));
                return;
            }
            onList(names, fileNames);
        };
        input.click();
    }

    // Returns the old list, or shows what is missing and returns null.
    function readOldList() {
        const oldSet = parseUsernames($('old-list').value);
        if (oldSet.size > 0) return oldSet;
        $('compare-results').replaceChildren(notice('Paste or load the old list first.', true));
        $('old-list').focus();
        return null;
    }

    function runComparison(type) {
        const container = $('compare-results');
        const oldSet = readOldList();
        if (!oldSet) return;
        return runJob($(`btn-run-compare-${type}`), container, async onProgress => {
            const result = await extractUsers(type, onProgress);
            renderComparison(container, type === 'followers' ? 'Followers' : 'Following', oldSet, result);
        });
    }

    function runFileComparison() {
        const oldSet = readOldList();
        if (!oldSet) return;
        pickList((users, fileNames) => {
            renderComparison($('compare-results'), fileNames, oldSet, { users, complete: true });
        });
    }

    // 9. NAVIGATION
    const tabs = Array.from(document.querySelectorAll('.menu-btn'));
    function showView(tab) {
        for (const t of tabs) {
            const isActive = t === tab;
            t.classList.toggle('active', isActive);
            if (isActive) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
            $(t.dataset.view).hidden = !isActive;
        }
    }

    tabs.forEach(tab => { tab.onclick = () => showView(tab); });
    ['followers', 'following'].forEach(type => {
        $(`btn-start-${type}`).onclick = () => runExtraction(type);
        $(`btn-run-compare-${type}`).onclick = () => runComparison(type);
    });
    $('btn-load-old').onclick = () => pickList(names => { $('old-list').value = Array.from(names).join('\n'); });
    $('btn-run-compare-file').onclick = runFileComparison;
    showView(tabs[0]);
})();
//26
