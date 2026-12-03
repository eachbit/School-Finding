/**
 * 校园失物招领 · 管理端视图
 * 数据概览 / 信息审核 / 认领处理（审核、撤销、交接）/ 操作日志
 */

import { api, toast, go, openModal, confirmBox, promptBox, bindPager, buildQuery, errorState } from './core.js';
import { evidenceButton, openEvidencePreview } from './claim-evidence.js';
import {
    esc, escLines, fmtTime, relTime, typePill, typeText, itemStatusPill, claimStatusPill,
    loadingHtml, pagerHtml, actionLabel, TARGET_LABEL, itemStatusText, itemImage,
    statusChips, workspaceHeader, workspaceEmpty, dateRangeFields, bindDateRange
} from './tpl.js';

const str = v => (v === null || v === undefined ? '' : String(v).trim());

const adminSections = [
    ['#/admin', '工作台'],
    ['#/admin/items', '信息审核'],
    ['#/admin/claims', '认领处理'],
    ['#/admin/logs', '操作日志']
];

function adminHeader(el, active, title, description) {
    el.classList.add('workspace', 'admin-workspace');
    return workspaceHeader(title, description, '<a class="btn btn-ghost" href="#/items">信息广场 <span aria-hidden="true">↗</span></a>') +
        '<nav class="admin-sections" aria-label="管理工作区">' + adminSections.map(([href, label]) =>
            '<a href="' + href + '"' + (active === href ? ' aria-current="page"' : '') + '>' + label + '</a>'
        ).join('') + '</nav>';
}

function kv(rows) {
    return '<dl class="kv">' + rows.filter(Boolean).map(pair =>
        '<dt>' + esc(pair[0]) + '</dt><dd>' + pair[1] + '</dd>'
    ).join('') + '</dl>';
}

function block(label, value, fallback) {
    return '<div class="claim-block"><div class="k">' + esc(label) + '</div><div class="v">' +
        (value ? escLines(value) : '<span class="muted">' + esc(fallback || '未填写') + '</span>') +
        '</div></div>';
}

function distribution(title, values) {
    const entries = values || [];
    const maximum = Math.max(1, ...entries.map(entry => Number(entry.count) || 0));
    return '<section class="card"><div class="card-head"><h2 class="card-title">' + esc(title) + '</h2>' +
        '<span class="small muted">已公开信息</span></div><div class="card-body distribution">' +
        (entries.length ? entries.map(entry => '<div class="distribution-row"><span title="' + esc(entry.name) + '">' + esc(entry.name) + '</span>' +
            '<div class="distribution-track"><div style="width:' + ((Number(entry.count) || 0) / maximum * 100) + '%"></div></div>' +
            '<strong>' + esc(entry.count) + '</strong></div>').join('') : '<div class="note">暂无已公开信息可供统计。</div>') +
        '</div></section>';
}

/* ================================ 概览 ================================ */

export async function dashboardView(ctx) {
    const el = ctx.el;
    const header = adminHeader(el, '#/admin', '管理工作台', '集中处理发布审核、认领核验和线下交接。');
    const { startDate = '', endDate = '' } = ctx.query;
    el.innerHTML = header +
        '<form class="toolbar dashboard-filter" id="dashboard-filter">' +
        dateRangeFields(startDate, endDate, '发布日期') +
        '<div class="filter-actions"><button class="btn btn-primary" type="submit">应用日期</button>' +
        '<a class="btn btn-ghost" href="#/admin">查看全部日期</a></div></form>' +
        '<div class="workspace-content" id="dashboard-results">' + loadingHtml('正在汇总数据…') + '</div>';
    const form = el.querySelector('#dashboard-filter');
    bindDateRange(form);
    form.addEventListener('submit', event => {
        event.preventDefault();
        go('/admin' + buildQuery({ startDate: form.startDate.value, endDate: form.endDate.value }));
    });
    const area = el.querySelector('#dashboard-results');

    let stats;
    let logs;
    try {
        const result = await Promise.all([
            api('/api/admin/statistics', { query: { startDate, endDate } }),
            api('/api/admin/logs', { query: { limit: 6 } })
        ]);
        stats = result[0];
        logs = result[1];
    } catch (err) {
        area.innerHTML = errorState(err.message);
        return;
    }

    area.innerHTML = completionOverview(stats) +
        '<section class="dashboard-tasks"><h2>当前业务状态</h2>' +
        '<div class="stats admin-stats">' +
        dashboardStat('#/admin/claims?status=PENDING', '待审核认领', stats.pendingClaimCount, '处理待审申请', 'pending') +
        dashboardStat('#/admin/items?status=PUBLIC&type=FOUND', '已公开拾物', stats.publicFoundCount, '查看公开记录', 'public') +
        dashboardStat('#/admin/items?status=CLAIMED&type=FOUND', '已领取拾物', stats.claimedFoundCount, '查看已交接记录', 'handed') +
        '</div></section>' +
        '<div class="analytics-grid">' + distribution('物品类别分布', stats.categoryCounts) + distribution('校园地点分布', stats.locationCounts) + '</div>' +

        '<div class="detail admin-overview">' +
        '<div class="detail-main">' +
        '<section class="card"><div class="card-head"><h2 class="card-title">最近操作</h2>' +
        '<a class="btn btn-sm btn-ghost" href="#/admin/logs">全部日志</a></div>' +
        '<div class="card-body">' +
        (logs.length ? '<div class="timeline">' + logs.map(logItem).join('') + '</div>'
            : '<div class="note">还没有任何操作记录。</div>') +
        '</div></section>' +
        '</div>' +

        '<aside class="detail-side">' +
        '<section class="card card-pad stack"><h2 class="card-title">快捷操作</h2>' +
        '<div class="action-stack">' +
        '<a class="btn btn-primary" href="#/admin/items?status=PENDING">审核待审信息</a>' +
        '<a class="btn btn-ghost" href="#/admin/claims?status=PENDING">处理待审认领</a>' +
        '<a class="btn btn-ghost" href="#/admin/claims?status=APPROVED">确认交接</a>' +
        '</div></section></aside></div>';
}

const percentNumber = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });

function completionOverview(stats) {
    const { completionRate, eligibleFoundCount, completedFoundCount, trend = [] } = stats;
    const percent = completionRate == null ? '—' : percentNumber.format(completionRate) + '%';
    const ratio = eligibleFoundCount == null || completedFoundCount == null
        ? '暂无统计数据'
        : '已交接 ' + completedFoundCount + ' 件，共 ' + eligibleFoundCount + ' 件纳入统计';
    return '<section class="card completion-overview" aria-labelledby="completion-title">' +
        '<div class="card-head"><div><h2 class="card-title" id="completion-title">拾物找回情况</h2>' +
        '<p class="small muted">按发布日期筛选曾审核公开的拾物，同一物品只计一次。交接状态截至查询时。</p></div></div>' +
        '<div class="card-body completion-body">' +
        '<div class="completion-kpi"><span>找回完成率</span><strong>' + percent + '</strong><p>' + ratio + '</p></div>' +
        '<div class="completion-trend"><h3>按发布日期</h3>' + completionTrend(trend) + '</div></div></section>';
}

function completionTrend(trend) {
    if (!trend.length) return '<p class="note">这个日期范围内暂无可统计的拾物。</p>';
    const maximum = trend.reduce((peak, row) => Math.max(peak, row.publishedCount, row.completedCount), 1);
    const rows = trend.map(({ date, publishedCount, completedCount }) =>
        '<tr><th scope="row">' + esc(date) + '</th>' +
        '<td><span class="trend-bars" aria-hidden="true">' +
        '<i style="--bar:' + (publishedCount / maximum * 100) + '%"></i>' +
        '<i style="--bar:' + (completedCount / maximum * 100) + '%"></i></span></td>' +
        '<td>' + esc(publishedCount) + '</td><td>' + esc(completedCount) + '</td></tr>').join('');
    return '<div class="trend-scroll" role="region" aria-label="每日发布和已交接趋势" tabindex="0">' +
        '<table class="trend-table"><thead><tr><th scope="col">发布日期</th><th scope="col">趋势</th>' +
        '<th scope="col">发布</th><th scope="col">已交接</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
}

function dashboardStat(href, title, value, action, tone) {
    return '<a class="stat admin-stat admin-stat-' + tone + '" href="' + href + '">' +
        '<span class="stat-label">' + title + '</span><strong class="stat-value">' + esc(value) + '</strong>' +
        '<span class="stat-foot">' + action + ' <span aria-hidden="true">→</span></span></a>';
}

function logItem(log) {
    return '<div class="tl-item"><div class="tl-dot"></div><div>' +
        '<div class="tl-head"><span class="tl-title">' + esc(actionLabel(log.action)) + '</span>' +
        '<span class="pill pill-muted">' + esc(TARGET_LABEL[log.targetType] || log.targetType || '') +
        ' #' + esc(log.targetId) + '</span></div>' +
        '<div class="tl-meta">' + esc(log.operatorName || '—') + ' · ' + esc(fmtTime(log.createdAt)) +
        (relTime(log.createdAt) ? ' · ' + esc(relTime(log.createdAt)) : '') + '</div>' +
        (log.opinion ? '<div class="tl-opinion">' + esc(log.opinion) + '</div>' : '') +
        '</div></div>';
}

/* ================================ 信息审核 ================================ */

const ITEM_FILTERS = [
    { value: 'PENDING', text: '待审核' },
    { value: 'PUBLIC', text: '已公开' },
    { value: 'REJECTED', text: '已驳回' },
    { value: 'CLOSED', text: '已关闭' },
    { value: 'CLAIMED', text: '已领取' },
    { value: 'ALL', text: '全部' }
];

export async function itemsView(ctx) {
    const el = ctx.el;
    const q = ctx.query || {};
    const status = ITEM_FILTERS.some(f => f.value === q.status) ? q.status : 'PENDING';
    const type = q.type === 'LOST' || q.type === 'FOUND' ? q.type : '';
    const keyword = str(q.keyword);
    const page = Math.max(1, parseInt(q.page, 10) || 1);

    const toHash = over => {
        const next = Object.assign({ status, type, keyword, page }, over || {});
        const params = new URLSearchParams();
        params.set('status', next.status);
        if (next.type) params.set('type', next.type);
        if (next.keyword) params.set('keyword', next.keyword);
        if (next.page > 1) params.set('page', next.page);
        return '/admin/items?' + params.toString();
    };

    el.innerHTML = adminHeader(el, '#/admin/items', '信息审核', '核对发布内容后公开或驳回，可在详情中查看非公开字段。') +
        '<div class="chips workspace-filters" id="status-chips" role="group" aria-label="信息审核状态">' + statusChips(ITEM_FILTERS, status) + '</div>' +
        '<form class="toolbar" id="filter-form">' +
        '<select class="select" name="type" aria-label="类型">' +
        '<option value="">全部类型</option>' +
        '<option value="LOST"' + (type === 'LOST' ? ' selected' : '') + '>失物</option>' +
        '<option value="FOUND"' + (type === 'FOUND' ? ' selected' : '') + '>拾物</option>' +
        '</select>' +
        '<input class="input w-key" name="keyword" value="' + esc(keyword) + '" placeholder="搜索标题或描述" aria-label="关键词">' +
        '<button class="btn btn-primary" type="submit">筛选</button>' +
        '<a class="btn btn-ghost" href="#/admin/items?status=PENDING">重置</a>' +
        '</form>' +
        '<div id="table-area" class="workspace-content">' + loadingHtml() + '</div>';

    el.querySelector('#status-chips').addEventListener('click', e => {
        const btn = e.target.closest('button[data-status]');
        if (!btn) return;
        go(toHash({ status: btn.dataset.status, page: 1 }));
    });

    el.querySelector('#filter-form').addEventListener('submit', e => {
        e.preventDefault();
        const form = e.currentTarget;
        go(toHash({ type: form.type.value, keyword: str(form.keyword.value), page: 1 }));
    });

    const area = el.querySelector('#table-area');
    let data;
    try {
        data = await api('/api/admin/items', {
            query: { status: status === 'ALL' ? '' : status, type, keyword, page, size: 10 }
        });
    } catch (err) {
        area.innerHTML = errorState(err.message);
        return;
    }

    if (!data.records.length) {
        area.innerHTML = workspaceEmpty('没有符合条件的信息', '可以切换状态，或清空关键词重新筛选。');
        return;
    }

    const rows = data.records.map(it => {
        const acts = ['<button class="btn btn-sm btn-ghost" data-detail="' + it.id + '">详情</button>'];
        if (it.status === 'PENDING') {
            acts.push('<button class="btn btn-sm btn-ok" data-pass="' + it.id + '">通过</button>');
            acts.push('<button class="btn btn-sm btn-danger" data-reject="' + it.id + '">驳回</button>');
        }
        return '<tr role="row">' +
            '<td class="cell-title" role="cell"><a href="#/items/' + it.id + '">' + esc(it.title) + '</a>' +
            '<div class="small muted">' + esc(it.category || '—') + ' · #' + it.id + '</div></td>' +
            '<td role="cell" data-label="类型">' + typePill(it.type) + '</td>' +
            '<td role="cell" data-label="状态">' + itemStatusPill(it.status) + '</td>' +
            '<td role="cell" data-label="发布者">' + esc(it.publisherName || '—') + '</td>' +
            '<td role="cell" data-label="发布时间" class="nowrap muted small">' + esc(fmtTime(it.createdAt)) + '</td>' +
            '<td role="cell" class="workspace-table-actions"><div class="row-actions">' + acts.join('') + '</div></td>' +
            '</tr>';
    }).join('');

    area.innerHTML = '<div class="card table-wrap"><table class="table workspace-table" role="table" aria-label="信息审核记录">' +
        '<thead><tr><th scope="col">标题</th><th scope="col">类型</th><th scope="col">状态</th><th scope="col">发布者</th><th scope="col">发布时间</th><th scope="col">操作</th></tr></thead>' +
        '<tbody role="rowgroup">' + rows + '</tbody></table></div>' +
        pagerHtml({ page: data.page, size: data.size, total: data.total });

    bindPager(el, p => go(toHash({ page: p })));

    const reload = () => itemsView(ctx);

    area.addEventListener('click', async e => {
        const detail = e.target.closest('[data-detail]');
        if (detail) {
            await openItemModal(Number(detail.dataset.detail), reload);
            return;
        }
        const pass = e.target.closest('[data-pass]');
        if (pass) {
            const ok = await confirmBox({
                title: '通过这条信息？',
                message: '通过后信息会立即出现在公开列表，所有登录学生都能看到（联系方式仍隐藏）。',
                okText: '通过并公开'
            });
            if (!ok) return;
            try {
                await api('/api/admin/items/' + pass.dataset.pass + '/review', {
                    method: 'POST',
                    body: { pass: true, opinion: '信息完整，通过' }
                });
                toast('已通过并公开');
                reload();
            } catch (err) {
                toast(err.message, 'error');
            }
            return;
        }
        const reject = e.target.closest('[data-reject]');
        if (reject) {
            const opinion = await promptBox({
                title: '驳回这条信息',
                label: '审核意见（必填，发布者能看到）',
                placeholder: '例如：描述过于简略，请补充物品特征后重新提交',
                multiline: true,
                required: true
            });
            if (opinion === null) return;
            try {
                await api('/api/admin/items/' + reject.dataset.reject + '/review', {
                    method: 'POST',
                    body: { pass: false, opinion }
                });
                toast('已驳回');
                reload();
            } catch (err) {
                toast(err.message, 'error');
            }
        }
    });
}

async function openItemModal(id, reload) {
    let item;
    try {
        item = await api('/api/items/' + id);
    } catch (err) {
        toast(err.message, 'error');
        return;
    }

    const footerActions = item.status === 'PENDING'
        ? '<button class="btn btn-danger" data-reject>驳回</button>' +
        '<button class="btn btn-primary" data-pass>通过并公开</button>'
        : '<button class="btn btn-ghost" data-close>关闭</button>';

    openModal({
        title: '信息详情',
        width: 680,
        body:
            '<div class="stack">' +
            '<div class="row">' + typePill(item.type) + itemStatusPill(item.status) +
            '<span class="muted small">#' + item.id + '</span></div>' +
            '<h3 style="font-size:18px">' + esc(item.title) + '</h3>' +
            (item.imageUrl ? '<div class="detail-photo">' + itemImage(item) + '</div>' : '') +
            '<div class="prose">' + escLines(item.description) + '</div>' +
            kv([
                ['类别', esc(item.category || '—')],
                ['地点', esc(item.location || '—')],
                ['发生时间', esc(fmtTime(item.happenTime))],
                ['颜色', item.color ? esc(item.color) : '<span class="muted">未填</span>'],
                ['发布者', esc(item.publisherName || '—')],
                ['联系方式', esc(item.contact || '—')],
                item.reviewOpinion ? ['审核意见', esc(item.reviewOpinion)] : null
            ]) +
            '<div class="claim-body" style="grid-template-columns:1fr 1fr">' +
            block('隐藏特征', item.hiddenFeature, '未填写') +
            block('验证问题', item.verifyQuestion, '未设置') +
            block('参考答案', item.verifyAnswer, '未设置') +
            '</div></div>',
        footer: footerActions,
        onMount(panel, close) {
            const doPass = async () => {
                const ok = await confirmBox({
                    title: '通过这条信息？',
                    message: '通过后立即公开。',
                    okText: '通过'
                });
                if (!ok) return;
                try {
                    await api('/api/admin/items/' + item.id + '/review', {
                        method: 'POST',
                        body: { pass: true, opinion: '信息完整，通过' }
                    });
                    toast('已通过并公开');
                    close();
                    reload();
                } catch (err) {
                    toast(err.message, 'error');
                }
            };
            const doReject = async () => {
                const opinion = await promptBox({
                    title: '驳回这条信息',
                    label: '审核意见（必填）',
                    multiline: true,
                    required: true
                });
                if (opinion === null) return;
                try {
                    await api('/api/admin/items/' + item.id + '/review', {
                        method: 'POST',
                        body: { pass: false, opinion }
                    });
                    toast('已驳回');
                    close();
                    reload();
                } catch (err) {
                    toast(err.message, 'error');
                }
            };
            const passBtn = panel.querySelector('[data-pass]');
            const rejectBtn = panel.querySelector('[data-reject]');
            if (passBtn) passBtn.addEventListener('click', doPass);
            if (rejectBtn) rejectBtn.addEventListener('click', doReject);
        }
    });
}

/* ================================ 认领处理 ================================ */

const CLAIM_FILTERS = [
    { value: 'PENDING', text: '待审核' },
    { value: 'APPROVED', text: '已通过' },
    { value: 'HANDED', text: '已交接' },
    { value: 'REJECTED', text: '已驳回' },
    { value: 'REVOKED', text: '已撤销' },
    { value: 'CANCELLED', text: '已取消' },
    { value: 'ALL', text: '全部' }
];

export async function claimsView(ctx) {
    const el = ctx.el;
    const q = ctx.query || {};
    const status = CLAIM_FILTERS.some(f => f.value === q.status) ? q.status : 'PENDING';
    const itemId = str(q.itemId);
    const page = Math.max(1, parseInt(q.page, 10) || 1);

    const toHash = over => {
        const next = Object.assign({ status, itemId, page }, over || {});
        const params = new URLSearchParams();
        params.set('status', next.status);
        if (next.itemId) params.set('itemId', next.itemId);
        if (next.page > 1) params.set('page', next.page);
        return '/admin/claims?' + params.toString();
    };

    el.innerHTML = adminHeader(el, '#/admin/claims', '认领处理', '核对认领材料，审核通过后确认线下交接。') +
        '<div class="chips workspace-filters" id="status-chips" role="group" aria-label="认领审核状态">' + statusChips(CLAIM_FILTERS, status) + '</div>' +
        '<form class="toolbar" id="filter-form">' +
        '<input class="input" name="itemId" value="' + esc(itemId) + '" inputmode="numeric" placeholder="按物品 ID 筛选" aria-label="物品 ID">' +
        '<button class="btn btn-primary" type="submit">筛选</button>' +
        '<a class="btn btn-ghost" href="#/admin/claims?status=PENDING">重置</a>' +
        '</form>' +
        '<div id="table-area" class="workspace-content">' + loadingHtml() + '</div>';

    el.querySelector('#status-chips').addEventListener('click', e => {
        const btn = e.target.closest('button[data-status]');
        if (!btn) return;
        go(toHash({ status: btn.dataset.status, page: 1 }));
    });

    el.querySelector('#filter-form').addEventListener('submit', e => {
        e.preventDefault();
        go(toHash({ itemId: str(e.currentTarget.itemId.value), page: 1 }));
    });

    const area = el.querySelector('#table-area');
    const reload = () => claimsView(ctx);

    let data;
    try {
        data = await api('/api/admin/claims', {
            query: {
                status: status === 'ALL' ? '' : status,
                itemId: itemId && /^\d+$/.test(itemId) ? itemId : '',
                page,
                size: 10
            }
        });
    } catch (err) {
        area.innerHTML = errorState(err.message);
        return;
    }

    if (!data.records.length) {
        area.innerHTML = workspaceEmpty('没有符合条件的申请', '可以切换状态或清空物品编号，查看其他认领申请。');
        return;
    }

    const rows = data.records.map(c =>
        '<tr role="row">' +
        '<td class="cell-title" role="cell"><a href="#/items/' + c.itemId + '">' + esc(c.itemTitle) + '</a>' +
        '<div class="small muted">物品 #' + c.itemId + ' · ' + typeText(c.itemType) + '</div></td>' +
        '<td role="cell" data-label="申请人">' + esc(c.applicantName || '—') + '</td>' +
        '<td role="cell" data-label="状态">' + claimStatusPill(c.status) + '</td>' +
        '<td role="cell" class="nowrap muted small" data-label="提交时间">' + esc(fmtTime(c.createdAt)) + '</td>' +
        '<td role="cell" class="workspace-table-actions"><div class="row-actions">' +
        '<button class="btn btn-sm btn-ghost" data-detail="' + c.id + '">详情</button>' +
        (c.status === 'PENDING'
            ? '<button class="btn btn-sm btn-ok" data-pass="' + c.id + '">通过</button>' +
            '<button class="btn btn-sm btn-danger" data-reject="' + c.id + '">驳回</button>'
            : '') +
        (c.status === 'APPROVED'
            ? '<button class="btn btn-sm btn-primary" data-handover="' + c.id + '">交接</button>'
            : '') +
        '</div></td></tr>').join('');

    area.innerHTML = '<div class="card table-wrap"><table class="table workspace-table" role="table" aria-label="认领审核记录">' +
        '<thead><tr><th scope="col">物品</th><th scope="col">申请人</th><th scope="col">状态</th><th scope="col">提交时间</th><th scope="col">操作</th></tr></thead>' +
        '<tbody role="rowgroup">' + rows + '</tbody></table></div>' +
        pagerHtml({ page: data.page, size: data.size, total: data.total });

    bindPager(el, p => go(toHash({ page: p })));

    area.addEventListener('click', async e => {
        const detail = e.target.closest('[data-detail]');
        if (detail) {
            await openClaimModal(Number(detail.dataset.detail), reload);
            return;
        }
        const pass = e.target.closest('[data-pass]');
        if (pass) {
            await approveClaim(Number(pass.dataset.pass), reload);
            return;
        }
        const reject = e.target.closest('[data-reject]');
        if (reject) {
            await rejectClaim(Number(reject.dataset.reject), reload);
            return;
        }
        const handover = e.target.closest('[data-handover]');
        if (handover) {
            await handoverClaim(Number(handover.dataset.handover), reload);
        }
    });
}

async function approveClaim(id, reload) {
    const ok = await confirmBox({
        title: '通过这份认领申请？',
        message: '通过后物品仍可继续交接；同一物品只能有一份通过的申请，请确保已核对证明与隐藏特征。',
        okText: '通过'
    });
    if (!ok) return;
    try {
        await api('/api/admin/claims/' + id + '/review', { method: 'POST', body: { pass: true, opinion: '核对无误，通过' } });
        toast('已通过申请');
        reload();
    } catch (err) {
        toast(err.message, 'error');
    }
}

async function rejectClaim(id, reload) {
    const opinion = await promptBox({
        title: '驳回这份认领申请',
        label: '驳回理由（必填，申请人能看到）',
        placeholder: '例如：证明与隐藏特征不符，请补充细节',
        multiline: true,
        required: true
    });
    if (opinion === null) return;
    try {
        await api('/api/admin/claims/' + id + '/review', { method: 'POST', body: { pass: false, opinion } });
        toast('已驳回申请');
        reload();
    } catch (err) {
        toast(err.message, 'error');
    }
}

async function handoverClaim(id, reload) {
    const ok = await confirmBox({
        title: '确认已完成线下交接？',
        message: '确认后申请变为「已交接」，物品变为「已领取」，不能重复确认。',
        okText: '确认交接'
    });
    if (!ok) return;
    try {
        await api('/api/admin/claims/' + id + '/handover', { method: 'POST' });
        toast('交接完成');
        reload();
    } catch (err) {
        toast(err.message, 'error');
    }
}

async function revokeClaim(id, reload) {
    const opinion = await promptBox({
        title: '撤销这份已通过的申请',
        label: '撤销原因（必填）',
        placeholder: '例如：申请人放弃领取',
        multiline: true,
        required: true
    });
    if (opinion === null) return;
    try {
        await api('/api/admin/claims/' + id + '/revoke', { method: 'POST', query: { opinion } });
        toast('已撤销申请');
        reload();
    } catch (err) {
        toast(err.message, 'error');
    }
}

async function openClaimModal(id, reload) {
    let claim;
    try {
        claim = await api('/api/admin/claims/' + id);
    } catch (err) {
        toast(err.message, 'error');
        return;
    }

    let footer = '<button class="btn btn-ghost" data-close>关闭</button>';
    if (claim.status === 'PENDING') {
        footer = '<button class="btn btn-ghost" data-close>关闭</button>' +
            '<button class="btn btn-danger" data-reject>驳回</button>' +
            '<button class="btn btn-primary" data-pass>通过申请</button>';
    } else if (claim.status === 'APPROVED') {
        footer = '<button class="btn btn-ghost" data-close>关闭</button>' +
            '<button class="btn btn-danger" data-revoke>撤销</button>' +
            '<button class="btn btn-primary" data-handover>交接确认</button>';
    }

    openModal({
        title: '认领申请详情',
        width: 720,
        body:
            '<div class="stack">' +
            '<div class="row">' + claimStatusPill(claim.status) + typePill(claim.itemType) +
            '<span class="muted small">申请 #' + claim.id + ' · 物品 #' + claim.itemId + '</span></div>' +
            '<h3 style="font-size:18px">' + esc(claim.itemTitle) + '</h3>' +
            kv([
                ['申请人', esc(claim.applicantName || '—')],
                ['物品状态', itemStatusPill(claim.itemStatus)],
                ['提交时间', esc(fmtTime(claim.createdAt))],
                ['审核人', esc(claim.reviewerName || '—')],
                ['交接人', esc(claim.handoverByName || '—')],
                claim.reviewOpinion ? ['处理意见', esc(claim.reviewOpinion)] : null
            ]) +
            '<div class="claim-body" style="grid-template-columns:1fr 1fr">' +
            block('申请人证明', claim.proof) +
            block('验证问题回答', claim.answer, '未填写') +
            block('物品隐藏特征', claim.itemHiddenFeature, '未设置') +
            block('验证参考答案', claim.itemVerifyAnswer, '未设置') +
            '</div>' +
            (claim.evidenceId == null ? '' : '<div class="evidence-actions">' + evidenceButton(claim.evidenceId) + '</div>') +
            (claim.itemVerifyQuestion
                ? '<div class="note"><div><strong>验证问题：</strong>' + esc(claim.itemVerifyQuestion) + '</div></div>'
                : '') +
            '</div>',
        footer,
        onMount(panel, close) {
            const bind = (sel, fn) => {
                const btn = panel.querySelector(sel);
                if (btn) btn.addEventListener('click', fn);
            };
            bind('[data-evidence-id]', event => openEvidencePreview(event.currentTarget.dataset.evidenceId));
            bind('[data-pass]', async () => {
                close();
                await approveClaim(claim.id, reload);
            });
            bind('[data-reject]', async () => {
                close();
                await rejectClaim(claim.id, reload);
            });
            bind('[data-revoke]', async () => {
                close();
                await revokeClaim(claim.id, reload);
            });
            bind('[data-handover]', async () => {
                close();
                await handoverClaim(claim.id, reload);
            });
        }
    });
}

/* ================================ 操作日志 ================================ */

export async function logsView(ctx) {
    const el = ctx.el;
    const limit = [20, 50, 100].includes(Number(ctx.query.limit)) ? Number(ctx.query.limit) : 50;

    el.innerHTML = adminHeader(el, '#/admin/logs', '操作日志', '查看认领、审核与交接记录，按最近操作排序。') +
        '<div class="toolbar workspace-log-toolbar">' +
        '<div class="seg" id="limit-seg" role="group" aria-label="显示记录数">' +
        [20, 50, 100].map(n => '<button type="button" data-limit="' + n + '" class="' +
            (n === limit ? 'active' : '') + '" aria-pressed="' + (n === limit) + '">最近 ' + n + ' 条</button>').join('') +
        '</div></div>' +
        '<div id="log-area" class="workspace-content">' + loadingHtml() + '</div>';

    el.querySelector('#limit-seg').addEventListener('click', e => {
        const btn = e.target.closest('button[data-limit]');
        if (btn) go('/admin/logs?limit=' + btn.dataset.limit);
    });

    const area = el.querySelector('#log-area');
    let logs;
    try {
        logs = await api('/api/admin/logs', { query: { limit } });
    } catch (err) {
        area.innerHTML = errorState(err.message);
        return;
    }

    area.innerHTML = logs.length
        ? '<section class="card"><div class="card-head"><h2 class="card-title">操作记录</h2><span class="small muted">' +
            logs.length + ' 条</span></div><div class="card-body timeline">' + logs.map(logItem).join('') + '</div></section>'
        : workspaceEmpty('还没有操作日志', '审核信息、提交认领或确认交接后，这里会显示相应的记录。');
}
