import { api, openModal, session } from './core.js';
import { esc, loadingHtml } from './tpl.js';

const imageTypes = ['image/jpeg', 'image/png'];

export function evidenceButton(id) {
    return id == null ? '' : '<button type="button" class="btn btn-sm btn-ghost" data-evidence-id="' +
        esc(id) + '">查看凭证图片</button>';
}

export function evidencePicker() {
    return '<div class="field evidence-picker">' +
        '<label for="claim-evidence">凭证图片（选填）</label>' +
        '<div class="evidence-controls"><input class="input" type="file" id="claim-evidence" accept="image/jpeg,image/png,.jpg,.jpeg,.png" aria-describedby="evidence-help evidence-error">' +
        '<button type="button" class="btn btn-sm btn-ghost" id="remove-evidence" hidden>移除</button></div>' +
        '<p class="hint" id="evidence-help">最多 1 张 JPG 或 PNG，5 MB 以内。仅你和有权限处理此申请的管理员可查看。</p>' +
        '<p id="evidence-error" class="small evidence-error" role="alert" hidden></p>' +
        '</div>';
}

export function bindEvidencePicker(panel) {
    const input = panel.querySelector('#claim-evidence');
    const remove = panel.querySelector('#remove-evidence');
    const error = panel.querySelector('#evidence-error');
    let evidenceId;
    const setError = message => {
        error.textContent = message;
        error.hidden = !message;
        input.setAttribute('aria-invalid', String(Boolean(message)));
    };
    input.addEventListener('change', () => {
        evidenceId = undefined;
        const file = input.files[0];
        remove.hidden = !file;
        if (file && (!imageTypes.includes(file.type) || !file.size || file.size > 5 * 1024 * 1024)) {
            setError('请选择 5 MB 以内的 JPG 或 PNG 图片。');
            return;
        }
        setError('');
    });
    remove.addEventListener('click', () => {
        input.value = '';
        evidenceId = undefined;
        remove.hidden = true;
        setError('');
        input.focus();
    });
    return {
        setBusy(busy) {
            input.disabled = busy;
            remove.disabled = busy;
        },
        validate() {
            if (error.hidden) return true;
            input.focus();
            return false;
        },
        async upload(signal) {
            if (!input.files.length || evidenceId != null) return evidenceId;
            const data = new FormData();
            data.append('file', input.files[0]);
            const uploaded = await api('/api/claim-evidence', { method: 'POST', body: data, signal });
            if (uploaded?.evidenceId == null) throw new Error('上传凭证后未收到文件编号，请重试。');
            evidenceId = uploaded.evidenceId;
            return evidenceId;
        }
    };
}

export function openEvidencePreview(id) {
    const controller = new AbortController();
    let imageUrl;
    openModal({
        title: '认领凭证图片',
        width: 720,
        body: '<div class="evidence-preview" aria-live="polite">' + loadingHtml('正在读取认领凭证…') + '</div>',
        footer: '<button type="button" class="btn btn-ghost" data-close>关闭</button>',
        onMount(panel) {
            loadEvidence(panel.querySelector('.evidence-preview'));
        },
        onClose() {
            controller.abort();
            if (imageUrl) URL.revokeObjectURL(imageUrl);
        }
    });

    async function loadEvidence(area) {
        try {
            const token = session.token;
            if (!token) throw new Error('请登录后查看认领凭证。');
            const response = await fetch('/api/claim-evidence/' + encodeURIComponent(id), {
                headers: { Authorization: token, Accept: 'image/jpeg, image/png' },
                cache: 'no-store',
                signal: controller.signal
            });
            if ([401, 403, 404].includes(response.status)) throw new Error('凭证不存在或当前账号无权查看。');
            if (!response.ok) throw new Error('暂时无法读取凭证，请关闭后重试。');
            const blob = await response.blob();
            if (controller.signal.aborted) return;
            if (!imageTypes.includes(blob.type) || !blob.size) throw new Error('暂时无法读取凭证，请关闭后重试。');
            imageUrl = URL.createObjectURL(blob);
            const image = document.createElement('img');
            image.alt = '认领凭证图片';
            image.src = imageUrl;
            area.replaceChildren(image);
        } catch (err) {
            if (!controller.signal.aborted) area.textContent = err.message || '暂时无法读取凭证。';
        }
    }
}
