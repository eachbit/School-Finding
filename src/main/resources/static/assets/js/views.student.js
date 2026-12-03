/**
 * 校园失物招领 · 学生端视图
 * 登录注册 / 公开列表 / 详情与匹配 / 发布编辑 / 我的发布 / 我的认领
 */

import { api, session, toast, go, openModal, confirmBox, bindPager, buildQuery, errorState } from './core.js';
import { bindEvidencePicker, evidenceButton, evidencePicker, openEvidencePreview } from './claim-evidence.js';
import {
    esc, escLines, relTime, fmtTime, fmtDate, typePill, itemStatusPill, claimStatusPill,
    itemCard, emptyState, loadingHtml, pagerHtml, toInputTime, fromInputTime,
    CATEGORIES, itemStatusText, itemImage, safeImageUrl, statusChips, workspaceHeader, workspaceEmpty, dateRangeFields, bindDateRange
} from './tpl.js';

const str = v => (v === null || v === undefined ? '' : String(v).trim());
let fieldSequence = 0;

function pageHead(title, sub, actions) {
    return '<div class="page-head">' +
        '<div><h1 class="page-title">' + esc(title) + '</h1>' +
        (sub ? '<p class="page-sub">' + sub + '</p>' : '') + '</div>' +
        (actions ? '<div class="row">' + actions + '</div>' : '') +
        '</div>';
}

function field(label, control, opts) {
    const o = opts || {};
    const controlName = /\bname="([^"]+)"/.exec(control);
    const controlId = controlName ? 'field-' + controlName[1] + '-' + (++fieldSequence) : '';
    if (controlId) control = control.replace(/<(input|select|textarea)\b/, '<$1 id="' + controlId + '"');
    return '<div class="field' + (o.span ? ' span-2' : '') + '">' +
        '<label' + (controlId ? ' for="' + controlId + '"' : '') + '>' + esc(label) + (o.required ? '<span class="req">*</span>' : '') + '</label>' +
        control +
        (o.hint ? '<span class="hint">' + esc(o.hint) + '</span>' : '') +
        '</div>';
}

function categoryDatalist() {
    return '<datalist id="category-list">' +
        CATEGORIES.map(c => '<option value="' + esc(c) + '"></option>').join('') +
        '</datalist>';
}

/* ================================ 登录 / 注册 ================================ */

export async function loginView(ctx) {
    if (session.token) {
        go('/items');
        return;
    }

    ctx.el.innerHTML =
        '<div class="auth account-access"><div class="auth-grid">' +
        '<section class="auth-art">' +
        '<div class="brand"><span class="brand-mark">' +
        '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">' +
        '<circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.5-3.5"></path></svg></span>' +
        '<span class="brand-text">校园失物招领</span></div>' +
        '<div class="auth-story"><h2>失物有线索，<br>找回有进度。</h2>' +
        '<p>登录后可搜索校园线索、发布失物或拾物，并查看认领进度。</p></div>' +
        '<img class="account-artwork" src="/assets/campus-return.webp" width="900" height="662" alt="">' +
        '</section>' +

        '<section class="auth-form" aria-labelledby="auth-title">' +
        '<div><h1 class="auth-title" id="auth-title">登录校园账号</h1>' +
        '<p class="auth-sub">使用已注册的用户名和密码。</p></div>' +
        '<div class="tabs" id="auth-tabs" role="group" aria-label="账号操作">' +
        '<button type="button" data-tab="login" class="active" aria-pressed="true" aria-controls="login-form">登录</button>' +
        '<button type="button" data-tab="register" aria-pressed="false" aria-controls="register-form">注册</button>' +
        '</div>' +

        '<form id="login-form" class="stack">' +
        field('用户名', '<input class="input" name="username" required maxlength="50" autocomplete="username" placeholder="请输入用户名">') +
        field('密码', '<input class="input" name="password" type="password" required maxlength="64" autocomplete="current-password" placeholder="请输入密码">') +
        '<p class="account-error" role="alert" hidden></p>' +
        '<button class="btn btn-primary btn-block" type="submit">登录</button>' +
        '</form>' +

        '<form id="register-form" class="stack hidden">' +
        field('用户名', '<input class="input" name="username" required minlength="4" maxlength="20" autocomplete="username" placeholder="4～20 个字符">', { hint: '注册校园学生账号' }) +
        field('密码', '<input class="input" name="password" type="password" required minlength="6" maxlength="32" autocomplete="new-password" placeholder="6~32 位">') +
        field('确认密码', '<input class="input" name="confirm" type="password" required minlength="6" maxlength="32" autocomplete="new-password" placeholder="再输一次">') +
        field('联系方式', '<input class="input" name="contact" maxlength="100" placeholder="手机号或微信号（选填）">') +
        '<p class="account-error" role="alert" hidden></p>' +
        '<button class="btn btn-primary btn-block" type="submit">注册并登录</button>' +
        '</form>' +
        '</section></div></div>';

    const tabs = ctx.el.querySelector('#auth-tabs');
    const loginForm = ctx.el.querySelector('#login-form');
    const registerForm = ctx.el.querySelector('#register-form');
    const showAuthError = (form, message = '') => {
        const feedback = form.querySelector('.account-error');
        feedback.textContent = message;
        feedback.hidden = !message;
    };

    tabs.addEventListener('click', e => {
        const btn = e.target.closest('button[data-tab]');
        if (!btn) return;
        tabs.querySelectorAll('button').forEach(b => {
            b.classList.toggle('active', b === btn);
            b.setAttribute('aria-pressed', String(b === btn));
        });
        const isLogin = btn.dataset.tab === 'login';
        ctx.el.querySelector('.auth-title').textContent = isLogin ? '登录校园账号' : '注册学生账号';
        ctx.el.querySelector('.auth-sub').textContent = isLogin ? '使用已注册的用户名和密码。' : '填写账号信息，注册后自动登录。';
        showAuthError(loginForm);
        showAuthError(registerForm);
        loginForm.classList.toggle('hidden', !isLogin);
        registerForm.classList.toggle('hidden', isLogin);
        (isLogin ? loginForm : registerForm).querySelector('input').focus();
    });

    loginForm.addEventListener('submit', async e => {
        e.preventDefault();
        showAuthError(loginForm);
        const btn = loginForm.querySelector('button[type="submit"]');
        btn.disabled = true;
        btn.textContent = '登录中…';
        try {
            const vo = await api('/api/auth/login', {
                method: 'POST',
                body: { username: str(loginForm.username.value), password: loginForm.password.value }
            });
            session.save(vo);
            toast('欢迎回来，' + vo.username);
            go('/items');
        } catch (err) {
            showAuthError(loginForm, err.message);
            btn.disabled = false;
            btn.textContent = '登录';
        }
    });

    registerForm.addEventListener('submit', async e => {
        e.preventDefault();
        showAuthError(registerForm);
        const username = str(registerForm.username.value);
        const password = registerForm.password.value;
        if (username.length < 4 || username.length > 20) {
            showAuthError(registerForm, '用户名长度需为 4～20 位');
            return;
        }
        if (password.length < 6 || password.length > 32) {
            showAuthError(registerForm, '密码长度需为 6～32 位');
            return;
        }
        if (password !== registerForm.confirm.value) {
            showAuthError(registerForm, '两次输入的密码不一致');
            return;
        }
        const btn = registerForm.querySelector('button[type="submit"]');
        btn.disabled = true;
        btn.textContent = '注册中…';
        try {
            const vo = await api('/api/auth/register', {
                method: 'POST',
                body: { username, password, contact: str(registerForm.contact.value) || null }
            });
            session.save(vo);
            toast('注册成功，已自动登录');
            go('/items');
        } catch (err) {
            showAuthError(registerForm, err.message);
            btn.disabled = false;
            btn.textContent = '注册并登录';
        }
    });
}

/* ================================ 公开列表 ================================ */

const workflowSteps = [
    ['发布失物或拾物', '填写物品特征、地点和时间，有照片可以一起上传。', 'M5 4h11v16H5zM8 8h5M8 12h5M8 16h2M19 7v8m-4-4h8'],
    ['查看系统匹配', '根据类别、标题、地点和时间推荐相似物品。', 'M10 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12Zm5 11 5 5M10 7v6m-3-3h6'],
    ['提交认领核验', '说明物品的独有特征，由管理员核对证明。', 'M12 3 4.5 6v5c0 4.5 3.2 8 7.5 10 4.3-2 7.5-5.5 7.5-10V6L12 3Zm-3 9 2 2 4-4'],
    ['确认物品交接', '核验通过后线下领取，管理员确认并记录结果。', 'm4 8 8-4 8 4v8l-8 4-8-4V8Zm0 0 8 4 8-4m-8 4v8m-4-10 8-4']
];
let pendingResultsFocus = '';

function workflowHtml() {
    return '<section class="recovery-flow" aria-labelledby="recovery-flow-title">' +
        '<h2 id="recovery-flow-title">从发布到交接</h2><ol class="workflow-steps">' +
        workflowSteps.map(([title, description, icon], index) =>
            '<li class="workflow-step" style="--step:' + index + '">' +
            '<span class="step-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="' + icon + '"/></svg></span>' +
            '<h3>' + title + '</h3><p>' + description + '</p></li>').join('') +
        '</ol></section>';
}

function revealOnScroll(section) {
    if (!section || !('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const observer = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) return;
        section.classList.add('in-view');
        observer.disconnect();
    }, { threshold: .14 });
    observer.observe(section);
    window.addEventListener('hashchange', () => observer.disconnect(), { once: true });
}

function scrollToSection(section) {
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    section.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
}

export async function listView(ctx) {
    const el = ctx.el;
    const resultsFocus = pendingResultsFocus;
    pendingResultsFocus = '';
    const q = ctx.query || {};
    const type = q.type === 'LOST' || q.type === 'FOUND' ? q.type : '';
    const filters = {
        type,
        category: str(q.category),
        location: str(q.location),
        keyword: str(q.keyword),
        startDate: str(q.startDate),
        endDate: str(q.endDate),
        page: Math.max(1, parseInt(q.page, 10) || 1),
        size: 9
    };

    const toHash = over => {
        const next = Object.assign({}, filters, over || {});
        return '/items' + buildQuery({
            type: next.type, category: next.category, location: next.location, keyword: next.keyword,
            startDate: next.startDate, endDate: next.endDate, page: next.page > 1 ? next.page : ''
        });
    };

    el.innerHTML =
        '<div class="recovery-board"><section class="recovery-hero' + (resultsFocus ? '' : ' animate-art') +
        '"><div class="recovery-intro">' +
        '<span class="recovery-label">校园失物招领</span><h1>在校园里，<br><em>找回丢失的物品</em></h1>' +
        '<p>搜索校园里的失物和拾物线索，或发布一条信息，让系统推荐可能匹配的物品。</p>' +
        '<div class="recovery-actions"><button class="btn btn-primary" type="button" data-browse>查找物品 <span aria-hidden="true">↓</span></button>' +
        '<a class="btn btn-ghost" href="#/publish">发布失物或拾物</a></div></div>' +
        '<div class="recovery-art"><img src="/assets/campus-return.webp" width="900" height="662" alt="" fetchpriority="high"></div></section>' +
        '<section class="board-results" aria-labelledby="board-title">' +
        '<div class="page-head"><div><h2 class="page-title" id="board-title" tabindex="-1">校园信息广场</h2>' +
        '<p class="page-sub"><b id="total-count">…</b> 条符合条件的信息 · 最新发布优先</p></div>' +
        '<a class="text-link" href="#/my/items">查看我的发布 <span aria-hidden="true">→</span></a></div>' +
        '<form class="toolbar board-filter" id="filter-form"><div class="filter-terms">' +
        '<div class="seg" id="type-seg">' +
        [['', '全部'], ['LOST', '失物'], ['FOUND', '拾物']].map(([value, label]) =>
            '<button type="button" data-type="' + value + '" aria-pressed="' + (type === value) +
            '" class="' + (type === value ? 'active' : '') + '">' + label + '</button>').join('') +
        '</div>' +
        '<input class="input w-key" name="keyword" value="' + esc(filters.keyword) + '" placeholder="搜索标题或描述" aria-label="关键词">' +
        '<input class="input" name="location" value="' + esc(filters.location) + '" placeholder="地点" aria-label="地点">' +
        '<input class="input" name="category" list="category-list" value="' + esc(filters.category) + '" placeholder="类别" aria-label="类别">' +
        categoryDatalist() +
        '</div><div class="filter-by-date">' +
        dateRangeFields(filters.startDate, filters.endDate, '发生日期') +
        '<div class="filter-actions">' +
        '<button class="btn btn-primary" type="submit">筛选</button>' +
        '<a class="btn btn-ghost" href="#/items">重置</a>' +
        '</div></div></form>' +
        '<div id="list-area" aria-live="polite" aria-busy="true">' + loadingHtml('正在加载校园信息…') + '</div></section>' +
        workflowHtml() + '</div>';

    const listArea = el.querySelector('#list-area');
    const results = el.querySelector('.board-results');
    el.querySelector('[data-browse]').addEventListener('click', () => {
        el.querySelector('#board-title').focus({ preventScroll: true });
        scrollToSection(results);
    });
    revealOnScroll(el.querySelector('.recovery-flow'));

    const navigateResults = (over, selector) => {
        pendingResultsFocus = selector;
        go(toHash(over));
    };
    if (resultsFocus) {
        results.querySelector(resultsFocus)?.focus({ preventScroll: true });
        results.scrollIntoView({ block: 'start' });
    }

    el.querySelector('#type-seg').addEventListener('click', e => {
        const btn = e.target.closest('button[data-type]');
        if (btn) navigateResults({ type: btn.dataset.type, page: 1 }, '#type-seg .active');
    });
    const filterForm = el.querySelector('#filter-form');
    bindDateRange(filterForm);
    filterForm.addEventListener('submit', e => {
        e.preventDefault();
        const form = e.currentTarget;
        navigateResults({
            keyword: str(form.keyword.value), location: str(form.location.value), category: str(form.category.value),
            startDate: form.startDate.value, endDate: form.endDate.value, page: 1
        }, '#filter-form button[type="submit"]');
    });
    filterForm.querySelector('a').addEventListener('click', e => {
        if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
        e.preventDefault();
        navigateResults({ type: '', keyword: '', location: '', category: '', startDate: '', endDate: '', page: 1 }, '#type-seg .active');
    });

    let data;
    try {
        data = await api('/api/items', { query: filters });
    } catch (err) {
        el.querySelector('#total-count').textContent = '—';
        listArea.innerHTML = errorState(err.message);
        return;
    } finally {
        listArea.setAttribute('aria-busy', 'false');
    }

    el.querySelector('#total-count').textContent = data.total;

    if (!data.records.length) {
        listArea.innerHTML = emptyState('🔍', '还没有符合条件的信息',
            '换个关键词或清空筛选看看，也可以自己发布一条失物/拾物。',
            '<a class="btn btn-primary" href="#/publish">发布信息</a>');
        return;
    }

    listArea.innerHTML = '<div class="grid board-grid">' + data.records.map(itemCard).join('') + '</div>' +
        pagerHtml({ page: data.page, size: data.size, total: data.total });

    bindPager(el, page => navigateResults({ page }, '#board-title'));
}

/* ================================ 详情 ================================ */

export async function detailView(ctx) {
    const el = ctx.el;
    const id = ctx.params.id;

    el.innerHTML = loadingHtml('正在加载信息…');

    let item;
    try {
        item = await api('/api/items/' + encodeURIComponent(id));
    } catch (err) {
        el.innerHTML = errorState(err.message);
        return;
    }

    const me = session.user;
    const isOwner = !!me && item.publisherId === me.id;
    const isAdmin = session.isAdmin;
    const canEdit = isOwner && (item.status === 'PENDING' || item.status === 'REJECTED');
    const canClose = isOwner && item.status === 'PUBLIC';
    const canReopen = isOwner && item.status === 'CLOSED';
    const canClaim = !isOwner && item.status === 'PUBLIC';
    const canSeeMatches = item.status === 'PUBLIC' || isOwner || isAdmin;

    let matches = [];
    let matchError = '';
    let matchThreshold = null;
    if (canSeeMatches) {
        const config = api('/api/items/match-config').catch(() => null);
        try {
            matches = await api('/api/items/' + id + '/matches');
        } catch (err) {
            matchError = err.message;
        }
        const threshold = (await config)?.minScore;
        if (Number.isInteger(threshold) && threshold >= 0 && threshold <= 100) matchThreshold = threshold;
    }

    const meta = [
        ['类别', esc(item.category || '—')],
        ['地点', esc(item.location || '—')],
        ['发生时间', esc(fmtTime(item.happenTime)) + (relTime(item.happenTime) ? ' · ' + esc(relTime(item.happenTime)) : '')],
        item.color ? ['颜色', esc(item.color)] : null,
        ['发布者', esc(item.publisherName || '—')],
        ['发布时间', esc(fmtTime(item.createdAt))]
    ].filter(Boolean);

    const metaHtml = meta.map(pair =>
        '<div><dt>' + pair[0] + '</dt><dd>' + pair[1] + '</dd></div>'
    ).join('');

    const sideInfo = [
        ['当前状态', itemStatusPill(item.status)],
        item.contact ? ['联系方式', '<span class="mono">' + esc(item.contact) + '</span>'] : null,
        item.reviewOpinion ? ['审核意见', esc(item.reviewOpinion)] : null
    ].filter(Boolean);

    const actions = [
        canClaim ? '<button class="btn btn-primary" data-act="claim">' + (item.type === 'LOST' ? '我找到了' : '我要认领') + '</button>' : '',
        canEdit ? '<button class="btn btn-ghost" data-act="edit">编辑并重新送审</button>' : '',
        canClose ? '<button class="btn btn-ghost" data-act="close">关闭信息</button>' : '',
        canReopen ? '<button class="btn btn-ghost" data-act="reopen">重新发布</button>' : '',
        canSeeMatches ? '<button class="btn btn-soft" data-act="matches">查看匹配推荐</button>' : ''
    ].filter(Boolean);

    const matchHtml = matchError
        ? '<div class="note note-warn">匹配推荐加载失败，' + esc(matchError) + '</div><button class="btn btn-ghost" data-retry style="margin-top:12px">重新加载</button>'
        : matches.length
        ? '<div class="match-list">' + matches.map(m =>
            '<div class="match">' +
            '<div class="score" style="--p:' + Math.max(0, Math.min(100, Number(m.score) || 0)) + '"><span>' + esc(m.score) + '<small>分</small></span></div>' +
            '<div class="match-body">' +
            '<div class="match-title"><a href="#/items/' + m.itemId + '">' + esc(m.title) + '</a></div>' +
            '<div class="item-meta">' + typePill(m.type) +
            '<span>📍 ' + esc(m.location || '—') + '</span>' +
            '<span>🕒 ' + esc(relTime(m.happenTime)) + '</span></div>' +
            '<div class="reasons">' + (m.reasons || []).map(r => '<span class="reason' +
                (r.includes('颜色') && /\+\s*[1-9]/.test(r) ? ' reason-color' : '') + '">' + esc(r) + '</span>').join('') + '</div>' +
            '</div></div>').join('') + '</div>'
        : '<div class="note">暂时没有达到当前推荐门槛的匹配。可以核对已填的物品特征，或稍后再查看。</div>';

    const photoUrl = safeImageUrl(item.imageUrl);
    el.innerHTML =
        '<div class="crumb"><a href="#/items">校园信息广场</a><span>/</span><span>物品详情</span></div>' +
        '<div class="detail recovery-detail">' +
        '<div class="detail-main">' +
        '<section class="card card-pad detail-head">' +
        '<div class="row">' + typePill(item.type) + itemStatusPill(item.status) +
        '<span class="muted small">编号 #' + item.id + '</span></div>' +
        '<h1 class="detail-title">' + esc(item.title) + '</h1>' +
        '<dl class="meta-grid">' + metaHtml + '</dl>' +
        '</section>' +
        (photoUrl ? '<button type="button" class="detail-photo detail-photo-button" data-act="photo" aria-label="查看大图">' +
            itemImage(item) + '<span class="photo-view-label">查看大图 <span aria-hidden="true">↗</span></span></button>' : '') +

        '<section class="card"><div class="card-head"><span class="card-title">详细描述</span></div>' +
        '<div class="card-body"><div class="prose">' + escLines(item.description) + '</div></div></section>' +

        (item.verifyQuestion && item.status === 'PUBLIC'
            ? '<div class="note note-info"><div><strong>认领验证问题：</strong>' + esc(item.verifyQuestion) +
            '<div class="small muted" style="margin-top:4px">提交认领时一并回答，管理员会据此核对身份。</div></div></div>'
            : '') +

        (item.reviewOpinion && item.status === 'REJECTED'
            ? '<div class="note note-warn"><div><strong>审核意见：</strong>' + esc(item.reviewOpinion) +
            '<div class="small" style="margin-top:4px">按意见修改后可以重新提交审核。</div></div></div>'
            : '') +

        (canSeeMatches
            ? '<section class="card" id="matches"><div class="card-head">' +
            '<div><div class="card-title">匹配推荐</div>' +
            '<div class="small muted">按类别、标题、地点、时间和颜色计算相似度，满分 100 分。' +
            (matchThreshold == null ? '展示达到当前推荐门槛的候选。' : '当前推荐门槛为 ' + matchThreshold + ' 分。') + '</div></div>' +
            (matches.length ? '<span class="pill pill-brand">' + matches.length + ' 条</span>' : '') +
            '</div><div class="card-body">' + matchHtml + '</div></section>'
            : '') +
        '</div>' +

        '<aside class="detail-side">' +
        (actions.length
            ? '<section class="card card-pad stack"><div class="card-title">可执行操作</div>' +
            '<div class="action-stack">' + actions.join('') + '</div></section>'
            : '') +
        '<section class="card card-pad stack"><div class="card-title">' +
        (isOwner ? '我的信息' : '信息概览') + '</div>' +
        sideInfo.map(pair => '<div class="row-between"><span class="muted small">' + pair[0] + '</span><span>' + pair[1] + '</span></div>').join('') +
        (isOwner ? '<div class="divider"></div><div class="small muted">这是你发布的信息，公开列表中不会显示你的联系方式。</div>' : '') +
        '</section>' +
        '</aside></div>';

    const onAct = (name, handler) => {
        const btn = el.querySelector('[data-act="' + name + '"]');
        if (btn) btn.addEventListener('click', handler);
    };

    onAct('claim', () => openClaimModal(item));
    onAct('photo', () => openModal({
        title: item.title,
        width: 820,
        body: '<div class="item-photo-dialog">' + itemImage(item) + '</div>'
    }));
    onAct('matches', () => {
        const section = el.querySelector('#matches');
        if (section) scrollToSection(section);
    });
    revealOnScroll(el.querySelector('.match-list'));
    onAct('edit', () => go('/items/' + item.id + '/edit'));
    onAct('close', async () => {
        const ok = await confirmBox({
            title: '关闭这条信息？',
            message: '关闭后信息会从公开列表下架，之后可以随时重新发布并再次送审。',
            okText: '确认关闭',
            danger: true
        });
        if (!ok) return;
        try {
            await api('/api/items/' + item.id + '/close', { method: 'POST' });
            toast('已关闭');
            detailView(ctx);
        } catch (err) {
            toast(err.message, 'error');
        }
    });
    onAct('reopen', async () => {
        const ok = await confirmBox({
            title: '重新发布？',
            message: '信息会回到待审核状态，管理员通过后重新公开。',
            okText: '重新发布'
        });
        if (!ok) return;
        try {
            await api('/api/items/' + item.id + '/reopen', { method: 'POST' });
            toast('已重新提交审核');
            detailView(ctx);
        } catch (err) {
            toast(err.message, 'error');
        }
    });
}

function openClaimModal(item) {
    const controller = new AbortController();
    openModal({
        title: item.type === 'LOST' ? '提交拾获线索' : '提交认领申请',
        width: 580,
        body:
            '<div class="stack">' +
            '<div class="note note-info"><div>' + (item.type === 'LOST' ? '你找到的物品' : '你正在认领的物品') + '<strong> ' + esc(item.title) + '</strong>' +
            '<div class="small muted" style="margin-top:3px">编号 #' + item.id + ' · ' + esc(item.location || '') + '</div></div></div>' +
            (item.verifyQuestion
                ? '<div class="note"><div><strong>验证问题：</strong>' + esc(item.verifyQuestion) + '</div></div>'
                : '') +
            field('证明文字', '<textarea class="textarea" name="proof" maxlength="1000" rows="4" ' +
                'placeholder="写清楚只有失主/拾主才知道的细节，例如颜色、划痕、贴纸、里面装了什么"></textarea>',
                { required: true, hint: '管理员会拿它和物品的隐藏特征核对，不超过 1000 字' }) +
            field('验证问题回答', '<input class="input" name="answer" maxlength="100"' + (item.verifyQuestion ? ' required' : '') +
                ' placeholder="' + (item.verifyQuestion ? '请回答上方验证问题，最多 100 字' : '选填，最多 100 字') + '">', { required: !!item.verifyQuestion }) +
            evidencePicker() + '</div>',
        footer: '<button class="btn btn-ghost" data-close>取消</button>' +
            '<button class="btn btn-primary" data-submit>提交申请</button>',
        onClose() { controller.abort(); },
        onMount(panel, close) {
            const proof = panel.querySelector('[name="proof"]');
            const answer = panel.querySelector('[name="answer"]');
            const btn = panel.querySelector('[data-submit]');
            const evidence = bindEvidencePicker(panel);
            setTimeout(() => proof.focus(), 60);

            btn.addEventListener('click', async () => {
                const proofText = str(proof.value);
                const answerText = str(answer.value);
                if (!proofText) {
                    toast('证明文字不能为空', 'warn');
                    proof.focus();
                    return;
                }
                if (item.verifyQuestion && !answerText) {
                    toast('请填写验证问题回答', 'warn');
                    answer.focus();
                    return;
                }
                if (!evidence.validate()) return;
                btn.disabled = true;
                btn.textContent = '提交中…';
                proof.disabled = true;
                answer.disabled = true;
                evidence.setBusy(true);
                try {
                    const evidenceId = await evidence.upload(controller.signal);
                    if (controller.signal.aborted) return;
                    await api('/api/items/' + item.id + '/claims', {
                        method: 'POST',
                        body: { proof: proofText, answer: answerText || null, evidenceId },
                        signal: controller.signal
                    });
                    if (controller.signal.aborted) return;
                    close();
                    toast('认领申请已提交，等待管理员审核');
                    go('/my/claims');
                } catch (err) {
                    if (controller.signal.aborted) return;
                    toast(err.message, 'error');
                    btn.disabled = false;
                    btn.textContent = '提交申请';
                    proof.disabled = false;
                    answer.disabled = false;
                    evidence.setBusy(false);
                }
            });
        }
    });
}

/* ================================ 发布 / 编辑 ================================ */

export async function publishView(ctx) {
    renderItemForm(ctx, null);
}

export async function editView(ctx) {
    const el = ctx.el;
    el.innerHTML = loadingHtml('正在加载…');
    let item;
    try {
        item = await api('/api/items/' + encodeURIComponent(ctx.params.id));
    } catch (err) {
        el.innerHTML = errorState(err.message);
        return;
    }
    const me = session.user;
    if (!me || item.publisherId !== me.id) {
        el.innerHTML = errorState('只能编辑自己发布的信息');
        return;
    }
    if (item.status !== 'PENDING' && item.status !== 'REJECTED') {
        el.innerHTML = pageHead('无法编辑', '') +
            '<div class="note note-warn"><div>当前状态是「' + esc(itemStatusText(item.status)) +
            '」，只有待审核或已驳回的信息可以编辑。已公开的信息请先关闭，再重新发布。</div></div>' +
            '<div class="row" style="margin-top:16px"><a class="btn btn-ghost" href="#/items/' + item.id + '">返回详情</a></div>';
        return;
    }
    renderItemForm(ctx, item);
}

function renderItemForm(ctx, item) {
    const editing = !!(item && item.id);
    const data = item || { type: ctx.query.type === 'LOST' ? 'LOST' : 'FOUND', contact: session.user?.contact || '' };
    const nowLocal = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    const timeValue = data.happenTime ? toInputTime(data.happenTime) : nowLocal;

    ctx.el.innerHTML =
        '<div class="crumb"><a href="#/my/items">我的发布</a><span>/</span><span>' +
        (editing ? '编辑信息' : '发布信息') + '</span></div>' +
        pageHead(editing ? '编辑并重新送审' : '发布失物 / 拾物',
            editing
                ? '保存后状态会回到「待审核」，管理员重新通过后才会公开'
                : '提交后进入待审核，管理员通过后才会出现在公开列表') +
        '<form id="item-form" class="stack recovery-form">' +
        '<section class="card"><div class="card-head"><h2 class="card-title">物品信息</h2></div><div class="card-body form-grid">' +
        '<div class="field span-2"><label for="item-photo">物品照片</label><div class="upload-field">' +
        '<div id="photo-preview" class="photo-preview">' + (data.imageUrl ? itemImage(data) : '<span>添加一张清晰的物品照片</span>') + '</div>' +
        '<div class="stack"><input id="item-photo" type="file" accept="image/jpeg,image/png" class="input" aria-describedby="photo-help">' +
        '<span class="hint" id="photo-help">支持 JPG、PNG，大小不超过 5 MB。请避免展示证件号码等个人信息。</span>' +
        '<div class="row"><button class="btn btn-sm btn-ghost" type="button" id="remove-photo"' + (data.imageUrl ? '' : ' hidden') + '>移除照片</button>' +
        '<span class="hint" id="photo-status" role="status"></span></div></div></div></div>' +
        '<div class="field span-2"><label>信息类型<span class="req">*</span></label>' +
        '<div class="seg" id="type-seg">' +
        '<button type="button" data-type="LOST" class="' + (data.type === 'LOST' ? 'active' : '') + '">失物 · 我丢了东西</button>' +
        '<button type="button" data-type="FOUND" class="' + (data.type === 'FOUND' ? 'active' : '') + '">拾物 · 我捡到东西</button>' +
        '</div><input type="hidden" name="type" value="' + esc(data.type || 'FOUND') + '"></div>' +

        field('标题', '<input class="input" name="title" required maxlength="100" value="' + esc(data.title || '') +
            '" placeholder="一句话说清丢/捡了什么，例如：白色充电宝">', { required: true, span: true }) +

        field('类别', '<input class="input" name="category" required list="category-list" maxlength="32" value="' +
            esc(data.category || '') + '" placeholder="例如：电子设备">' + categoryDatalist(), { required: true }) +

        field('地点', '<input class="input" name="location" required maxlength="100" value="' +
            esc(data.location || '') + '" placeholder="例如：第三教学楼302教室">', { required: true }) +

        field('发生时间', '<input class="input" name="happenTime" type="datetime-local" required value="' +
            esc(timeValue) + '">', { required: true, hint: '丢失或捡到的时间' }) +

        field('颜色', '<input class="input" name="color" maxlength="32" value="' + esc(data.color || '') +
            '" placeholder="选填，例如：黑色">', { hint: '颜色一致可增加匹配分数，未填或无法识别时不加分。' }) +

        field('联系方式', '<input class="input" name="contact" required maxlength="100" value="' +
            esc(data.contact || '') + '" placeholder="手机号 / 微信号">', { required: true, hint: '不会出现在公开列表' }) +

        field('详细描述', '<textarea class="textarea" name="description" required maxlength="1000" rows="5" ' +
            'placeholder="描述物品特征、当时的情形、现在放在哪里等">' + esc(data.description || '') + '</textarea>',
            { required: true, span: true, hint: '最多 1000 字' }) +
        '</div></section>' +

        '<section class="card"><div class="card-head"><h2 class="card-title">核验信息（选填）</h2></div>' +
        '<div class="card-body"><p class="small muted" style="margin-bottom:14px">用于核对认领申请，仅管理员和发布者可查看参考答案。</p>' +
        '<div class="form-grid">' +
        field('隐藏特征', '<input class="input" name="hiddenFeature" maxlength="200" value="' +
            esc(data.hiddenFeature || '') + '" placeholder="只有真正的失主/拾主才知道的细节">', { span: true }) +
        field('验证问题', '<input class="input" name="verifyQuestion" maxlength="200" value="' +
            esc(data.verifyQuestion || '') + '" placeholder="例如：充电宝背面贴了什么？">') +
        field('验证答案', '<input class="input" name="verifyAnswer" maxlength="100" value="' +
            esc(data.verifyAnswer || '') + '" placeholder="仅管理员可见">') +
        '</div></div></section>' +

        '<div class="form-actions">' +
        '<a class="btn btn-ghost" href="' + (editing ? '#/items/' + data.id : '#/my/items') + '">取消</a>' +
        '<button class="btn btn-primary" type="submit">' + (editing ? '保存并重新送审' : '提交审核') + '</button>' +
        '</div></form>';

    const form = ctx.el.querySelector('#item-form');
    const seg = ctx.el.querySelector('#type-seg');
    const typeInput = form.querySelector('[name="type"]');
    const photoInput = form.querySelector('#item-photo');
    const photoPreview = form.querySelector('#photo-preview');
    const photoStatus = form.querySelector('#photo-status');
    const removePhoto = form.querySelector('#remove-photo');
    const submitButton = form.querySelector('button[type="submit"]');
    let imageUrl = data.imageUrl || '';
    let uploading = false;

    photoInput.addEventListener('change', async () => {
        const file = photoInput.files[0];
        if (!file) return;
        if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 5 * 1024 * 1024) {
            photoStatus.textContent = '请选择 5 MB 以内的 JPG 或 PNG 图片';
            photoInput.value = '';
            return;
        }
        uploading = true;
        submitButton.disabled = true;
        photoInput.disabled = true;
        removePhoto.disabled = true;
        photoStatus.textContent = '照片上传中…';
        try {
            const body = new FormData();
            body.append('file', file);
            const result = await api('/api/uploads', { method: 'POST', body });
            imageUrl = result.url;
            photoPreview.innerHTML = itemImage({ imageUrl, title: '待发布物品照片' });
            removePhoto.hidden = false;
            photoStatus.textContent = '照片已上传，提交信息后保存';
        } catch (err) {
            photoStatus.textContent = err.message;
            toast(err.message, 'error');
        } finally {
            uploading = false;
            submitButton.disabled = false;
            photoInput.disabled = false;
            removePhoto.disabled = false;
            photoInput.value = '';
        }
    });
    removePhoto.addEventListener('click', () => {
        imageUrl = '';
        photoPreview.innerHTML = '<span>添加一张清晰的物品照片</span>';
        photoStatus.textContent = '照片已移除，提交信息后保存';
        removePhoto.hidden = true;
    });

    seg.addEventListener('click', e => {
        const btn = e.target.closest('button[data-type]');
        if (!btn) return;
        typeInput.value = btn.dataset.type;
        seg.querySelectorAll('button').forEach(b => b.classList.toggle('active', b === btn));
    });

    form.addEventListener('submit', async e => {
        e.preventDefault();
        if (uploading) return;
        const btn = form.querySelector('button[type="submit"]');
        const body = {
            type: typeInput.value,
            imageUrl: imageUrl || null,
            title: str(form.title.value),
            description: str(form.description.value),
            category: str(form.category.value),
            location: str(form.location.value),
            happenTime: fromInputTime(form.happenTime.value),
            color: str(form.color.value) || null,
            contact: str(form.contact.value),
            hiddenFeature: str(form.hiddenFeature.value) || null,
            verifyQuestion: str(form.verifyQuestion.value) || null,
            verifyAnswer: str(form.verifyAnswer.value) || null
        };
        if (!body.happenTime) {
            toast('请选择发生时间', 'warn');
            form.happenTime.focus();
            return;
        }
        btn.disabled = true;
        btn.textContent = editing ? '保存中…' : '提交中…';
        try {
            if (editing) {
                await api('/api/items/' + data.id, { method: 'PUT', body });
                toast('已保存，重新进入待审核');
            } else {
                await api('/api/items', { method: 'POST', body });
                toast('发布成功，等待管理员审核');
            }
            go('/my/items');
        } catch (err) {
            toast(err.message, 'error');
            btn.disabled = false;
            btn.textContent = editing ? '保存并重新送审' : '提交审核';
        }
    });
}

/* ================================ 我的发布 ================================ */

export async function myItemsView(ctx) {
    const el = ctx.el;
    el.classList.add('workspace');
    const status = str(ctx.query.status);
    const page = Math.max(1, parseInt(ctx.query.page, 10) || 1);

    const chips = [
        { value: '', text: '全部' },
        { value: 'PENDING', text: '待审核' },
        { value: 'PUBLIC', text: '已公开' },
        { value: 'REJECTED', text: '已驳回' },
        { value: 'CLOSED', text: '已关闭' },
        { value: 'CLAIMED', text: '已领取' }
    ];

    el.innerHTML = workspaceHeader('我的发布', '查看发布状态，处理需要补充或更新的信息。',
        '<a class="btn btn-primary" href="#/publish">＋ 发布信息</a>') +
        '<div class="chips workspace-filters" id="status-chips" role="group" aria-label="发布状态">' + statusChips(chips, status) + '</div>' +
        '<div class="workspace-content" id="list-area">' + loadingHtml() + '</div>';

    el.querySelector('#status-chips').addEventListener('click', e => {
        const btn = e.target.closest('button[data-status]');
        if (!btn) return;
        go('/my/items' + (btn.dataset.status ? '?status=' + btn.dataset.status : ''));
    });

    const area = el.querySelector('#list-area');

    let data;
    try {
        data = await api('/api/me/items', { query: { status, page, size: 10 } });
    } catch (err) {
        area.innerHTML = errorState(err.message);
        return;
    }

    if (!data.records.length) {
        area.innerHTML = status
            ? workspaceEmpty('没有这个状态的记录', '切换到全部状态可查看其他发布记录。', '<a class="btn btn-ghost" href="#/my/items">查看全部</a>')
            : workspaceEmpty('还没有发布记录', '信息经管理员审核通过后，会出现在校园信息广场。', '<a class="btn btn-primary" href="#/publish">发布第一条信息</a>');
        return;
    }

    const rows = data.records.map(it => {
        const acts = ['<a class="btn btn-sm btn-ghost" href="#/items/' + it.id + '">详情</a>'];
        if (it.status === 'PENDING' || it.status === 'REJECTED') {
            acts.push('<button class="btn btn-sm btn-soft" data-edit="' + it.id + '">编辑</button>');
        }
        if (it.status === 'PUBLIC') {
            acts.push('<button class="btn btn-sm btn-ghost" data-close="' + it.id + '">关闭</button>');
        }
        if (it.status === 'CLOSED') {
            acts.push('<button class="btn btn-sm btn-soft" data-reopen="' + it.id + '">重新发布</button>');
        }
        return '<tr role="row">' +
            '<td class="cell-title" role="cell"><a href="#/items/' + it.id + '">' + esc(it.title) + '</a>' +
            (it.status === 'REJECTED' && it.reviewOpinion
                ? '<div class="small" style="color:var(--danger);margin-top:2px">' + esc(it.reviewOpinion) + '</div>'
                : '') + '</td>' +
            '<td role="cell" data-label="类型">' + typePill(it.type) + '</td>' +
            '<td role="cell" data-label="状态">' + itemStatusPill(it.status) + '</td>' +
            '<td role="cell" data-label="地点">' + esc(it.location || '—') + '</td>' +
            '<td role="cell" data-label="发生时间" class="nowrap muted small">' + esc(fmtTime(it.happenTime)) + '</td>' +
            '<td role="cell" class="workspace-table-actions"><div class="row-actions">' + acts.join('') + '</div></td>' +
            '</tr>';
    }).join('');

    area.innerHTML = '<div class="card table-wrap"><table class="table workspace-table" role="table" aria-label="发布记录">' +
        '<thead><tr><th scope="col">标题</th><th scope="col">类型</th><th scope="col">状态</th><th scope="col">地点</th><th scope="col">发生时间</th><th scope="col">操作</th></tr></thead>' +
        '<tbody role="rowgroup">' + rows + '</tbody></table></div>' +
        pagerHtml({ page: data.page, size: data.size, total: data.total });

    bindPager(el, p => go('/my/items' + buildStatusQuery(status, p)));

    area.addEventListener('click', async e => {
        const edit = e.target.closest('[data-edit]');
        if (edit) {
            go('/items/' + edit.dataset.edit + '/edit');
            return;
        }
        const close = e.target.closest('[data-close]');
        if (close) {
            const ok = await confirmBox({
                title: '关闭这条信息？',
                message: '关闭后从公开列表下架，可随时重新发布。',
                okText: '确认关闭',
                danger: true
            });
            if (!ok) return;
            try {
                await api('/api/items/' + close.dataset.close + '/close', { method: 'POST' });
                toast('已关闭');
                myItemsView(ctx);
            } catch (err) {
                toast(err.message, 'error');
            }
            return;
        }
        const reopen = e.target.closest('[data-reopen]');
        if (reopen) {
            try {
                await api('/api/items/' + reopen.dataset.reopen + '/reopen', { method: 'POST' });
                toast('已重新提交审核');
                myItemsView(ctx);
            } catch (err) {
                toast(err.message, 'error');
            }
        }
    });
}

function buildStatusQuery(status, page) {
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    if (page && page > 1) params.set('page', page);
    const qs = params.toString();
    return qs ? '?' + qs : '';
}

/* ================================ 个人资料 ================================ */

export async function profileView(ctx) {
    const el = ctx.el;
    el.classList.add('workspace');
    const header = workspaceHeader('个人资料', '管理用于发布信息与协助交接的联系方式。');
    el.innerHTML = header + loadingHtml('正在读取个人资料…');
    let user;
    try {
        user = await api('/api/me');
        session.updateUser(user);
    } catch (err) {
        el.innerHTML = header + errorState(err.message);
        return;
    }
    el.innerHTML = header +
        '<div class="profile-layout workspace-content"><section class="card profile-summary" aria-label="账号信息">' +
        '<span class="profile-avatar" aria-hidden="true">' + esc(user.username.slice(0, 1).toUpperCase()) + '</span>' +
        '<h2>' + esc(user.username) + '</h2><span class="pill pill-brand">' + (user.role === 'ADMIN' ? '管理员' : '学生') + '</span>' +
        '<dl class="kv"><dt>用户编号</dt><dd>#' + esc(user.id) + '</dd><dt>注册时间</dt><dd>' + esc(fmtDate(user.createdAt)) + '</dd></dl>' +
        '</section><form id="profile-form" class="card"><div class="card-head"><h2 class="card-title">联系方式</h2></div><div class="card-body stack">' +
        field('手机号或微信号', '<input class="input" name="contact" maxlength="100" autocomplete="tel" value="' + esc(user.contact || '') + '" placeholder="填写方便联系到你的方式">',
            { hint: '发布新信息时自动带入，已有发布的联系方式可在信息编辑页中更新。' }) +
        '<div class="form-actions"><span id="profile-feedback" class="small" role="status"></span>' +
        '<button class="btn btn-primary" type="submit">保存资料</button></div></div></form></div>';

    const form = el.querySelector('#profile-form');
    form.addEventListener('submit', async event => {
        event.preventDefault();
        const button = form.querySelector('button[type="submit"]');
        const feedback = form.querySelector('#profile-feedback');
        button.disabled = true;
        button.textContent = '保存中…';
        feedback.textContent = '';
        try {
            user = await api('/api/me', { method: 'PUT', body: { contact: str(form.contact.value) } });
            session.updateUser(user);
            feedback.textContent = '资料已保存';
            feedback.style.color = 'var(--ok)';
            toast('个人资料已更新');
        } catch (err) {
            feedback.textContent = err.message;
            feedback.style.color = 'var(--danger)';
        } finally {
            button.disabled = false;
            button.textContent = '保存资料';
        }
    });
}

/* ================================ 我的认领 ================================ */

const claimStages = [
    { value: '', text: '全部' },
    { value: 'PENDING', text: '待审核' },
    { value: 'APPROVED', text: '待交接' },
    { value: 'HANDED', text: '已交接' },
    { value: 'ENDED', text: '已结束' }
];

function claimStage(status) {
    return ['PENDING', 'APPROVED', 'HANDED'].includes(status) ? status : 'ENDED';
}

export async function myClaimsView(ctx, active = '') {
    const el = ctx.el;
    el.classList.add('workspace', 'claims-workspace');
    el.innerHTML = workspaceHeader('我的认领', '查看你提交的申请、审核结果和交接进度。',
        '<a class="btn btn-ghost" href="#/items">浏览校园信息 <span aria-hidden="true">↗</span></a>') +
        '<div id="list-area" class="workspace-content">' + loadingHtml() + '</div>';

    const area = el.querySelector('#list-area');
    let claims;
    try {
        claims = await api('/api/me/claims');
    } catch (err) {
        area.innerHTML = errorState(err.message);
        return;
    }

    if (!claims.length) {
        area.innerHTML = workspaceEmpty('还没有认领记录',
            '在信息广场找到自己的物品后，可以进入详情提交认领申请。',
            '<a class="btn btn-primary" href="#/items">前往信息广场</a>');
        return;
    }

    const counts = { '': claims.length, PENDING: 0, APPROVED: 0, HANDED: 0, ENDED: 0 };
    claims.forEach(claim => { counts[claimStage(claim.status)] += 1; });
    area.innerHTML = '<div class="chips workspace-filters" id="claim-status" role="group" aria-label="认领进度">' +
        statusChips(claimStages, active, counts) + '</div><div id="claim-records" class="stack" aria-live="polite"></div>';

    const records = area.querySelector('#claim-records');
    const renderRecords = () => {
        const visible = active ? claims.filter(claim => claimStage(claim.status) === active) : claims;
        records.innerHTML = visible.length
            ? visible.map(claimRecord).join('')
            : workspaceEmpty('没有这个状态的申请', '可以切换进度，查看其他认领记录。');
    };
    renderRecords();

    area.addEventListener('click', async e => {
        const filter = e.target.closest('[data-status]');
        if (filter) {
            active = filter.dataset.status;
            area.querySelectorAll('[data-status]').forEach(button => {
                button.classList.toggle('active', button === filter);
                button.setAttribute('aria-pressed', String(button === filter));
            });
            renderRecords();
            return;
        }

        const evidence = e.target.closest('[data-evidence-id]');
        if (evidence) {
            openEvidencePreview(evidence.dataset.evidenceId);
            return;
        }

        const btn = e.target.closest('[data-cancel]');
        if (!btn) return;
        const ok = await confirmBox({
            title: '取消认领申请？',
            message: '取消后可以重新提交，历史记录会保留。',
            okText: '取消申请',
            danger: true
        });
        if (!ok) return;
        try {
            await api('/api/claims/' + btn.dataset.cancel + '/cancel', { method: 'POST' });
            toast('已取消申请');
            await myClaimsView(ctx, active);
            el.querySelector('#claim-status .active')?.focus({ preventScroll: true });
        } catch (err) {
            toast(err.message, 'error');
        }
    });
}

function claimRecord(c) {
    const title = c.itemStatus === 'PUBLIC'
            ? '<a href="#/items/' + c.itemId + '">' + esc(c.itemTitle) + '</a>'
            : esc(c.itemTitle);
    const activeStage = { PENDING: '等待管理员核验', APPROVED: '审核通过，等待线下交接', HANDED: '物品已完成交接' }[c.status];
    return '<article class="card claim-card workspace-claim">' +
            '<div class="claim-head">' +
            '<div class="claim-heading"><h2 class="claim-title">' + title + '</h2>' +
            '<p class="claim-meta">申请 #' + esc(c.id) + ' · 提交于 ' + esc(fmtTime(c.createdAt)) + '</p></div>' +
            '<div class="row claim-state">' + typePill(c.itemType) + claimStatusPill(c.status) + '</div>' +
            '</div>' +
            (activeStage ? '<p class="claim-current"><span aria-hidden="true"></span>' + activeStage + '</p>' : '') +
            '<details class="claim-disclosure"><summary>申请材料</summary>' +
            '<div class="claim-body">' +
            '<div class="claim-block"><div class="k">我的证明</div><div class="v">' + escLines(c.proof) + '</div></div>' +
            '<div class="claim-block"><div class="k">验证问题回答</div><div class="v">' +
            (c.answer ? escLines(c.answer) : '<span class="muted">未填写</span>') + '</div></div>' +
        '</div>' + (c.evidenceId == null ? '' : '<div class="evidence-actions">' + evidenceButton(c.evidenceId) + '</div>') + '</details>' +
            (c.reviewOpinion
                ? '<div class="note' + (c.status === 'REJECTED' || c.status === 'REVOKED' ? ' note-warn' : '') +
                '"><div><strong>处理意见：</strong>' + esc(c.reviewOpinion) + '</div></div>'
                : '') +
            (c.status === 'HANDED'
                && c.handoverByName ? '<p class="small muted">交接经办：' + esc(c.handoverByName) + '</p>'
                : '') +
            (c.status === 'PENDING'
                ? '<div class="row"><button class="btn btn-sm btn-danger" data-cancel="' + c.id + '">取消申请</button></div>'
                : '') +
            '</article>';
}
