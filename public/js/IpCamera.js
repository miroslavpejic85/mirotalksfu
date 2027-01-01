/*
 * IP cameras panel (presenters only)
 * Adds RTSP surveillance/IP cameras to the room and controls them (start, stop, remove).
 * The server ingests the stream and publishes it as a video-only participant, so the browser
 * only manages the list. Exposes window.initIpCameraPanel(config) and window.IpCameraUtils.
 */
(function () {
    'use strict';

    const MAX_URL_LENGTH = 2048;
    const MAX_NAME_LENGTH = 32;
    const RUNNING_STATES = new Set(['connecting', 'live', 'reconnecting']);

    function t(text, namespace = 'labels') {
        const i18n = typeof window !== 'undefined' ? window.i18n : null;
        return i18n?.t ? i18n.t(text, namespace) : text;
    }

    // ####################################################
    // PURE HELPERS
    // ####################################################

    /**
     * Client-side pre-check of the form; the server does the authoritative validation (SSRF policy).
     * @returns {{name: string, url: string}|{error: string}}
     */
    function validateCameraInput(rawName, rawUrl) {
        const name = String(rawName || '')
            .trim()
            .slice(0, MAX_NAME_LENGTH);
        const url = String(rawUrl || '').trim();
        if (!url) return { error: t('Enter the RTSP URL') };
        if (url.length > MAX_URL_LENGTH) return { error: t('The RTSP URL is too long') };
        if (!/^rtsps?:\/\/[^\s/?#]+/i.test(url) || /\s/.test(url)) {
            return { error: t('The URL must start with rtsp:// or rtsps://') };
        }
        return { name, url };
    }

    function getStatusLabel(status) {
        switch (status) {
            case 'live':
                return t('Live');
            case 'connecting':
                return t('Connecting');
            case 'reconnecting':
                return t('Reconnecting');
            case 'error':
                return t('Error');
            default:
                return t('Stopped');
        }
    }

    function isRunning(status) {
        return RUNNING_STATES.has(status);
    }

    function formatRetry(nextRetryAt, now = Date.now()) {
        if (!nextRetryAt) return '';
        const seconds = Math.max(Math.ceil((nextRetryAt - now) / 1000), 0);
        return seconds > 0 ? t('Retrying in {seconds}s').replace('{seconds}', seconds) : t('Retrying now');
    }

    // ####################################################
    // PANEL
    // ####################################################

    /**
     * @param {object} config
     * @param {object} config.elements - DOM nodes by id (ipCameraForm, ipCameraName, ipCameraUrl,
     *        ipCameraAddButton, ipCameraList, ipCameraEmpty, ipCameraStatus)
     * @param {Function} config.request - (payload) => Promise<{cameras?: object[], error?: string}>
     * @param {Function} [config.confirmRemove] - (name, findButton) => Promise<boolean>
     * @param {Function} [config.onAdded] - (camera) => void
     */
    function initIpCameraPanel(config) {
        const el = config.elements || {};
        const request = config.request;
        const confirmRemove = config.confirmRemove || (async () => true);
        let cameras = [];
        let busy = false;
        let retryTimer = null;
        let statusTimer = null;

        // Success/info messages fade out on their own, errors stay until the next action
        function setStatus(message, state = 'info') {
            if (!el.ipCameraStatus) return;
            clearTimeout(statusTimer);
            el.ipCameraStatus.textContent = message || '';
            el.ipCameraStatus.dataset.state = state;
            el.ipCameraStatus.classList.toggle('hidden', !message);
            if (message && state !== 'error' && state !== 'busy') {
                statusTimer = setTimeout(() => setStatus(''), 5000);
            }
        }

        function setBusy(value) {
            busy = value;
            if (el.ipCameraAddButton) el.ipCameraAddButton.disabled = value;
            el.ipCameraList?.querySelectorAll('button').forEach((button) => (button.disabled = value));
        }

        async function send(payload) {
            let response;
            try {
                response = await request(payload);
            } catch (error) {
                response = { error: t('Unable to reach the server') };
            }
            if (Array.isArray(response?.cameras)) setCameras(response.cameras);
            return response || {};
        }

        function createButton(className, icon, label, onClick) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = `ipcam-action ${className}`;
            button.title = label;
            button.setAttribute('aria-label', label);
            const i = document.createElement('i');
            i.className = icon;
            i.setAttribute('aria-hidden', 'true');
            const text = document.createElement('span');
            text.textContent = label;
            button.append(i, text);
            button.addEventListener('click', onClick);
            button.disabled = busy;
            return button;
        }

        function renderItem(camera) {
            const li = document.createElement('li');
            li.className = 'ipcam-item';
            li.dataset.id = camera.id;
            li.dataset.status = camera.status;

            const header = document.createElement('div');
            header.className = 'ipcam-item-header';

            const name = document.createElement('strong');
            name.className = 'ipcam-item-name';
            name.textContent = camera.name;

            const badge = document.createElement('span');
            badge.className = 'ipcam-badge';
            badge.dataset.status = camera.status;
            badge.textContent = getStatusLabel(camera.status);

            header.append(name, badge);

            const url = document.createElement('small');
            url.className = 'ipcam-item-url';
            url.setAttribute('translate', 'no');
            url.textContent = camera.url || '';

            li.append(header, url);

            if (camera.error) {
                const error = document.createElement('small');
                error.className = 'ipcam-item-error';
                li.appendChild(error);
                updateErrorText(error, camera);
            }

            const actions = document.createElement('div');
            actions.className = 'ipcam-item-actions';
            if (isRunning(camera.status)) {
                actions.appendChild(
                    createButton('ipcam-stop', 'fas fa-stop-circle', t('Stop'), () => runAction('stop', camera))
                );
            } else {
                actions.appendChild(
                    createButton('ipcam-start', 'fa-solid fa-play', t('Start'), () => runAction('start', camera))
                );
            }
            actions.appendChild(
                createButton('ipcam-remove', 'fa-solid fa-trash', t('Remove'), () => runAction('remove', camera))
            );
            li.appendChild(actions);
            return li;
        }

        function updateErrorText(node, camera) {
            const retry = camera.status === 'reconnecting' ? formatRetry(camera.next_retry_at) : '';
            node.textContent = retry ? `${t(camera.error)} · ${retry}` : t(camera.error);
        }

        // Only the countdown text changes: the buttons are kept so a click in progress is never lost
        function tickRetries() {
            clearTimeout(retryTimer);
            const waiting = cameras.filter((camera) => camera.status === 'reconnecting' && camera.next_retry_at);
            if (!waiting.length || !el.ipCameraList) return;
            for (const camera of waiting) {
                const item = [...el.ipCameraList.children].find((li) => li.dataset.id === camera.id);
                const node = item?.querySelector('.ipcam-item-error');
                if (node) updateErrorText(node, camera);
            }
            retryTimer = setTimeout(tickRetries, 1000);
        }

        function render() {
            if (!el.ipCameraList) return;
            el.ipCameraList.replaceChildren(...cameras.map(renderItem));
            el.ipCameraEmpty?.classList.toggle('hidden', cameras.length > 0);
            tickRetries();
        }

        function setCameras(list) {
            cameras = Array.isArray(list) ? list.filter((camera) => camera && typeof camera.id === 'string') : [];
            render();
        }

        // The list is rendered anew when the status of a camera changes
        function findRemoveButton(id) {
            const item = [...(el.ipCameraList?.children || [])].find((li) => li.dataset.id === id);
            return item?.querySelector('.ipcam-remove') || null;
        }

        async function runAction(action, camera) {
            if (busy) return;
            if (action === 'remove' && !(await confirmRemove(camera.name, () => findRemoveButton(camera.id)))) return;
            setBusy(true);
            const response = await send({ action, id: camera.id });
            setBusy(false);
            if (response.error) setStatus(t(response.error), 'error');
            else setStatus('');
        }

        async function addCamera(event) {
            event?.preventDefault();
            if (busy) return;
            const input = validateCameraInput(el.ipCameraName?.value, el.ipCameraUrl?.value);
            if (input.error) {
                setStatus(input.error, 'error');
                el.ipCameraUrl?.focus();
                return;
            }
            setBusy(true);
            setStatus(t('Adding camera...'), 'busy');
            const response = await send({ action: 'add', name: input.name, url: input.url });
            setBusy(false);
            if (response.error) {
                setStatus(t(response.error), 'error');
                return;
            }
            // Never keep the camera credentials in the page longer than needed
            if (el.ipCameraUrl) el.ipCameraUrl.value = '';
            if (el.ipCameraName) el.ipCameraName.value = '';
            setStatus(t('Camera added, connecting...'), 'info');
            config.onAdded?.(cameras[cameras.length - 1]);
        }

        async function refresh() {
            const response = await send({ action: 'list' });
            if (response.error) setStatus(t(response.error), 'error');
        }

        function reset() {
            clearTimeout(retryTimer);
            clearTimeout(statusTimer);
            cameras = [];
            if (el.ipCameraUrl) el.ipCameraUrl.value = '';
            setStatus('');
            render();
        }

        el.ipCameraForm?.addEventListener('submit', addCamera);
        render();

        return { refresh, setCameras, reset, getCameras: () => cameras.slice() };
    }

    if (typeof window !== 'undefined') {
        window.initIpCameraPanel = initIpCameraPanel;
        window.IpCameraUtils = { validateCameraInput, getStatusLabel, isRunning, formatRetry };
    }

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = { initIpCameraPanel, validateCameraInput, getStatusLabel, isRunning, formatRetry };
    }
})();
