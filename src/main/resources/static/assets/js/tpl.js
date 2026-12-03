/**
 * 校园失物招领 · 纯渲染工具
 * 这里只有「数据 → HTML 字符串」的纯函数，不碰 DOM，便于自测。
 */

export const CATEGORIES = ['雨具', '电子设备', '箱包', '证件', '钥匙', '书籍', '衣物', '卡片', '其他'];

export const ITEM_STATUS = {
    PENDING: { text: '待审核', tone: 'warn' },
    PUBLIC: { text: '已公开', tone: 'ok' },
    REJECTED: { text: '已驳回', tone: 'danger' },
    CLOSED: { text: '已关闭', tone: 'muted' },
    CLAIMED: { text: '已领取', tone: 'brand' }
};

export const CLAIM_STATUS = {
    PENDING: { text: '待审核', tone: 'warn' },
    APPROVED: { text: '已通过', tone: 'brand' },
    REJECTED: { text: '已驳回', tone: 'danger' },
    CANCELLED: { text: '已取消', tone: 'muted' },
    HANDED: { text: '已交接', tone: 'ok' },
    REVOKED: { text: '已撤销', tone: 'danger' }
};

export const ACTION_LABEL = {
    ITEM_CREATE: '发布信息',
    ITEM_UPDATE: '编辑信息',
    ITEM_REOPEN: '重新发布',
    ITEM_REVIEW: '信息审核',
    ITEM_CLOSE: '信息关闭',
    CLAIM_SUBMIT: '提交认领',
    CLAIM_CANCEL: '取消认领',
    CLAIM_REVIEW: '认领审核',
    CLAIM_REVOKE: '撤销认领',
    CLAIM_HANDOVER: '交接确认'
};

export const TARGET_LABEL = { ITEM: '物品', CLAIM: '申请', USER: '用户' };

const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** 转义，所有用户输入进 HTML 前必须经过它 */
export function esc(value) {
    if (value === null || value === undefined) return '';
    return String(value).replace(/[&<>"']/g, ch => ESC_MAP[ch]);
}

/** 保留换行的文本 */
export function escLines(value) {
    return esc(value).replace(/\r?\n/g, '<br>');
}

export function empty(value) {
    return value === null || value === undefined || String(value).trim() === '';
}

/* ------------------------------ 时间 ------------------------------ */

function parseTime(value) {
    if (!value) return null;
    const normalized = String(value).trim().replace(' ', 'T');
    const d = new Date(normalized);
    return Number.isNaN(d.getTime()) ? null : d;
}

/** 2026-10-22 09:30 */
export function fmtTime(value) {
    if (!value) return '—';
    return String(value).slice(0, 16);
}

/** 2026-10-22 */
export function fmtDate(value) {
    if (!value) return '—';
    return String(value).slice(0, 10);
}

/** 3 小时前 */
export function relTime(value) {
    const d = parseTime(value);
    if (!d) return '';
    const diff = Date.now() - d.getTime();
    if (diff < 0) return '刚刚';
    const minutes = Math.floor(diff / 60000);
    if (minutes < 1) return '刚刚';
    if (minutes < 60) return minutes + ' 分钟前';
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return hours + ' 小时前';
    const days = Math.floor(hours / 24);
    if (days < 30) return days + ' 天前';
    return fmtDate(value);
}

/** 后端格式 → datetime-local 需要的格式 */
export function toInputTime(value) {
    if (!value) return '';
    return String(value).replace(' ', 'T').slice(0, 16);
}

/** datetime-local → 后端要求的 yyyy-MM-dd HH:mm:ss */
export function fromInputTime(value) {
    if (!value) return '';
    const text = String(value).replace('T', ' ');
    return text.length === 16 ? text + ':00' : text.slice(0, 19);
}

/* ------------------------------ 徽章 ------------------------------ */

export function typePill(type) {
    return type === 'LOST'
        ? '<span class="pill pill-lost"><span class="dot"></span>失物</span>'
        : '<span class="pill pill-found"><span class="dot"></span>拾物</span>';
}

export function typeText(type) {
    return type === 'LOST' ? '失物' : '拾物';
}

export function itemStatusPill(status) {
    const meta = ITEM_STATUS[status] || { text: status || '未知', tone: 'muted' };
    return '<span class="pill pill-' + meta.tone + '">' + esc(meta.text) + '</span>';
}

export function claimStatusPill(status) {
    const meta = CLAIM_STATUS[status] || { text: status || '未知', tone: 'muted' };
    return '<span class="pill pill-' + meta.tone + '">' + esc(meta.text) + '</span>';
}

export function itemStatusText(status) {
    return (ITEM_STATUS[status] || { text: status || '未知' }).text;
}

export function claimStatusText(status) {
    return (CLAIM_STATUS[status] || { text: status || '未知' }).text;
}

export function actionLabel(action) {
    return ACTION_LABEL[action] || action || '操作';
}

/* ------------------------------ 片段 ------------------------------ */

export function loadingHtml(text) {
    return '<div class="loading" role="status"><span class="spinner" aria-hidden="true"></span><span>' + esc(text || '正在加载…') + '</span></div>';
}

export function emptyState(icon, title, desc, actionHtml) {
    return '<div class="empty">' +
        '<div class="empty-icon">' + esc(icon || '🗂️') + '</div>' +
        '<h3>' + esc(title) + '</h3>' +
        (desc ? '<p>' + esc(desc) + '</p>' : '') +
        (actionHtml || '') +
        '</div>';
}

export function pagerHtml(state) {
    const total = Number(state.total) || 0;
    const size = Number(state.size) || 10;
    const page = Number(state.page) || 1;
    const pages = Math.max(1, Math.ceil(total / size));
    const from = total === 0 ? 0 : (page - 1) * size + 1;
    const to = Math.min(total, page * size);

    const buttons = [];
    buttons.push('<button data-page="' + (page - 1) + '"' + (page <= 1 ? ' disabled' : '') + '>上一页</button>');

    let start = Math.max(1, page - 2);
    const end = Math.min(pages, start + 4);
    start = Math.max(1, Math.min(start, end - 4));
    for (let i = start; i <= end; i++) {
        buttons.push('<button data-page="' + i + '" class="' + (i === page ? 'active' : '') + '">' + i + '</button>');
    }
    buttons.push('<button data-page="' + (page + 1) + '"' + (page >= pages ? ' disabled' : '') + '>下一页</button>');

    return '<div class="pager">' +
        '<span class="muted small">共 ' + total + ' 条' + (total ? '，当前 ' + from + '–' + to : '') + '</span>' +
        '<div class="pager-btns">' + buttons.join('') + '</div>' +
        '</div>';
}

export function itemCard(item) {
    const id = item.id;
    const foot = item.publisherName
        ? esc(item.publisherName) + ' · ' + esc(fmtDate(item.createdAt))
        : '发布于 ' + esc(fmtDate(item.createdAt));
    return '<article class="item-card">' +
        '<a class="item-visual" href="#/items/' + encodeURIComponent(id) + '" aria-label="查看' + esc(item.title) + '">' + cardThumbnail(item) + '</a>' +
        '<div class="item-content">' +
        '<div class="item-card-top">' + typePill(item.type) +
        '<span class="item-cat">' + esc(item.category || '未分类') + '</span></div>' +
        '<h3 class="item-title"><a href="#/items/' + id + '">' + esc(item.title) + '</a></h3>' +
        '<p class="item-desc">' + esc(item.description) + '</p>' +
        '<div class="item-meta">' +
        '<span>' + esc(item.location || '地点未填') + '</span>' +
        '<span>' + esc(fmtTime(item.happenTime)) + '</span>' +
        '</div>' +
        '<div class="item-foot">' +
        '<span class="nowrap">' + foot + '</span>' +
        '<a href="#/items/' + id + '">查看详情 →</a>' +
        '</div>' +
        '</div></article>';
}

export function safeImageUrl(value) {
    if (!value) return '';
    const url = String(value).trim();
    if (/^\/uploads\/[a-zA-Z0-9._-]+$/.test(url)) return url;
    try {
        const parsed = new URL(url);
        return ['http:', 'https:'].includes(parsed.protocol) ? parsed.href : '';
    } catch (err) {
        return '';
    }
}

export function itemImage(item) {
    const url = safeImageUrl(item.imageUrl);
    if (url) return '<img src="' + esc(url) + '" alt="' + esc(item.title || '物品照片') + '" loading="lazy">';
    return '<div class="item-placeholder category-' + Math.max(0, CATEGORIES.indexOf(item.category)) % 4 + '">' +
        '<span class="placeholder-character" aria-hidden="true">' + esc((item.category || '物').slice(0, 1)) + '</span>' +
        '<span>' + esc(item.category || '物品') + ' · 暂无照片</span></div>';
}

const categoryIcons = {
    '雨具': 'M3 12a9 9 0 0 1 18 0H3Zm9 0v6a2 2 0 1 0 4 0M12 3V2',
    '电子设备': 'M8 4h8a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm3 13h2',
    '箱包': 'M8 8V6a4 4 0 0 1 8 0v2M5 8h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2Zm3 4v5m8-5v5',
    '证件': 'M4 5h16v14H4zM7 15c0-3 5-3 5 0M9.5 12a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM15 10h2m-2 4h2',
    '钥匙': 'M13 10a5 5 0 1 0-3 4.6L12 17h3v3h5v-4l-6.8-6.2ZM8 10h.01',
    '书籍': 'M12 6c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1Zm0 0v14',
    '衣物': 'm8 4-5 3 2 5 3-1v9h8v-9l3 1 2-5-5-3c-1 3-7 3-8 0Z',
    '卡片': 'M4 6h16v12H4zM4 10h16M7 14h4'
};

function cardThumbnail(item) {
    if (safeImageUrl(item.imageUrl)) return itemImage(item);
    const icon = Object.hasOwn(categoryIcons, item.category)
        ? categoryIcons[item.category]
        : 'm4 8 8-4 8 4v8l-8 4-8-4V8Zm0 0 8 4 8-4m-8 4v8';
    const tone = Math.max(0, CATEGORIES.indexOf(item.category)) % 4;
    return '<div class="item-placeholder category-' + tone + '">' +
        '<svg class="placeholder-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="' + icon + '"/></svg>' +
        '<span>暂无照片</span></div>';
}

export function scoreRing(score) {
    const value = Math.max(0, Math.min(100, Number(score) || 0));
    return '<div class="score" style="--p:' + value + '"><span>' + value + '</span></div>';
}

export function categoryOptions(selected) {
    return CATEGORIES.map(c =>
        '<option value="' + esc(c) + '"' + (c === selected ? ' selected' : '') + '></option>'
    ).join('');
}

export function statusChips(options, active, counts) {
    return options.map(opt => {
        const count = counts && counts[opt.value] !== undefined ? counts[opt.value] : null;
        const selected = String(active || '') === String(opt.value);
        return '<button type="button" class="chip' + (selected ? ' active' : '') + '" aria-pressed="' + selected + '"' +
            ' data-status="' + esc(opt.value) + '">' + esc(opt.text) +
            (count === null ? '' : ' <span class="n">' + count + '</span>') +
            '</button>';
    }).join('');
}

export function workspaceHeader(title, description, actions = '') {
    return '<header class="workspace-head"><div>' +
        '<h1 class="page-title">' + esc(title) + '</h1>' +
        '<p class="page-sub">' + esc(description) + '</p></div>' +
        (actions ? '<div class="row workspace-actions">' + actions + '</div>' : '') + '</header>';
}

export function workspaceEmpty(title, description, actions = '') {
    return '<section class="empty workspace-empty">' +
        '<span class="workspace-empty-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 5h16v14H4zM8 9h8m-8 4h5"/></svg></span>' +
        '<h2>' + esc(title) + '</h2><p>' + esc(description) + '</p>' + actions + '</section>';
}

export function dateRangeFields(startDate, endDate, legend) {
    return '<fieldset class="date-range"><legend>' + esc(legend) + '</legend>' +
        '<label>开始日期<input class="input" type="date" name="startDate" min="0001-01-01" max="9999-12-31" value="' + esc(startDate) + '"></label>' +
        '<label>结束日期<input class="input" type="date" name="endDate" min="0001-01-01" max="9999-12-31" value="' + esc(endDate) + '"></label>' +
        '</fieldset>';
}

export function bindDateRange(form) {
    const start = form.elements.startDate;
    const end = form.elements.endDate;
    const validate = () => {
        end.setCustomValidity(start.value && end.value && start.value > end.value ? '结束日期不能早于开始日期。' : '');
    };
    start.addEventListener('input', validate);
    end.addEventListener('input', validate);
    validate();
}
