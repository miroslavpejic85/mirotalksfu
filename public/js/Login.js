'use strict';

console.log(window.location);

const usernameInput = document.getElementById('username');
const passwordInput = document.getElementById('password');
const loginForm = document.getElementById('loginForm');
const loginBtn = document.getElementById('loginButton');
const loginBtnText = document.getElementById('loginBtnText');
const loginBtnLoader = document.getElementById('loginBtnLoader');
const loginIconEl = document.getElementById('loginIconEl');

const joinRoomForm = document.getElementById('joinRoomForm');
const selectRoom = document.getElementById('selectRoom');
const joinSelectRoomBtn = document.getElementById('joinSelectRoomButton');
const generateRoomBtn = document.getElementById('generateRoomButton');

// From the /login response (HOST_USERS displayname)
let loginDisplayName = '';

// Keeps the English source so I18n.js can re-translate the attribute on a live language switch.
function setTranslatedAttribute(element, attribute, source, namespace) {
    element[`__i18nAttr_${attribute}`] = source;
    element.setAttribute(attribute, window.i18n?.t(source, namespace) || source);
}

const togglePasswordBtn = document.getElementById('togglePassword');
if (togglePasswordBtn) {
    togglePasswordBtn.onclick = () => {
        const isPassword = passwordInput.type === 'password';
        passwordInput.type = isPassword ? 'text' : 'password';
        togglePasswordBtn.querySelector('i').className = isPassword ? 'fa-solid fa-eye-slash' : 'fa-solid fa-eye';
        setTranslatedAttribute(togglePasswordBtn, 'title', isPassword ? 'Hide password' : 'Show password', 'buttons');
        setTranslatedAttribute(
            togglePasswordBtn,
            'aria-label',
            isPassword ? 'Hide password' : 'Show password',
            'buttons'
        );
        togglePasswordBtn.setAttribute('aria-pressed', isPassword ? 'true' : 'false');
    };
}

function setLoginLoading(loading) {
    loginBtn.disabled = loading;
    loginBtnText.style.display = loading ? 'none' : 'inline';
    loginBtnLoader.classList.toggle('show', loading);
    if (loading) {
        loginBtn.classList.remove('pulse');
    } else {
        loginBtn.classList.add('pulse');
    }
}

function showJoinRoomForm() {
    loginForm.style.opacity = '0';
    loginForm.style.transform = 'translateY(-10px)';
    setTimeout(() => {
        loginForm.style.display = 'none';
        joinRoomForm.classList.add('show');
        joinRoomForm.style.opacity = '0';
        joinRoomForm.style.transform = 'translateY(10px)';
        requestAnimationFrame(() => {
            joinRoomForm.style.opacity = '1';
            joinRoomForm.style.transform = 'translateY(0)';
        });
    }, 250);
}

joinSelectRoomBtn.onclick = (e) => {
    join();
};

if (generateRoomBtn) {
    generateRoomBtn.onclick = (e) => {
        e.preventDefault();
        const uuid = getUUID4();
        const custom = document.getElementById('customRoomInput');
        if (custom && custom.offsetParent !== null) {
            custom.value = uuid;
        } else if (selectRoom && selectRoom.style.display !== 'none') {
            popup(
                'warning',
                window.i18n?.t('Random room is available for Admin users only', 'toasts') ||
                    'Random room is available for Admin users only'
            );
        }
    };
}

const shareRoomBtn = document.getElementById('shareRoomButton');
if (shareRoomBtn) {
    shareRoomBtn.onclick = (e) => {
        e.preventDefault();
        const custom = document.getElementById('customRoomInput');
        const roomName =
            custom && custom.offsetParent !== null
                ? filterXSS(custom.value.trim())
                : selectRoom
                  ? filterXSS(selectRoom.value.trim())
                  : '';
        if (!roomName) {
            const inputEl = custom && custom.offsetParent !== null ? custom : selectRoom;
            if (inputEl) highlightEmpty(inputEl);
            return;
        }
        const roomUrl = window.location.origin + '/join/?room=' + encodeURIComponent(roomName);
        if (navigator.share) {
            const shareTitle = window.i18n?.t('Join my room', 'labels') || 'Join my room';
            navigator.share({ title: shareTitle, url: roomUrl }).catch(() => {});
        } else {
            navigator.clipboard
                .writeText(roomUrl)
                .then(() =>
                    popup(
                        'success',
                        window.i18n?.t('Room link copied to clipboard!', 'toasts') || 'Room link copied to clipboard!'
                    )
                )
                .catch(() =>
                    popup('warning', window.i18n?.t('Failed to copy link', 'toasts') || 'Failed to copy link')
                );
        }
    };
}

usernameInput.onkeyup = (e) => {
    if (e.keyCode === 13) {
        e.preventDefault();
        login();
    }
};
passwordInput.onkeyup = (e) => {
    if (e.keyCode === 13) {
        e.preventDefault();
        login();
    }
};

loginBtn.onclick = (e) => {
    login();
};

// URL of the room after a login. The host session is kept in a cookie: where the browser doesn't send it
// (MiroTalk embedded in another site, or a room on another server of a cluster) the login token goes in the URL instead.
function getJoinUrl(room, roomPath, token, tokenInUrl = window.self !== window.top) {
    if (!tokenInUrl) return '/join/' + (room ? window.location.search : roomPath);
    const params = new URLSearchParams(room ? window.location.search : '');
    if (!room) params.set('room', decodeURIComponent(roomPath));
    params.set('token', token);
    return '/join/?' + params.toString();
}

function login() {
    const username = filterXSS(document.getElementById('username').value);
    const password = filterXSS(document.getElementById('password').value);

    // http://localhost:3010/join/?room=test
    // http://localhost:3010/join/?room=test&roomPassword=0&name=admin&audio=0&video=0&screen=0&notify=0

    const qs = new URLSearchParams(window.location.search);
    const room = filterXSS(qs.get('room'));

    // http://localhost:3010/join/test
    const pathParts = window.location.pathname.split('/');
    const roomPath = filterXSS(pathParts[pathParts.length - 1]);

    if (username && password) {
        setLoginLoading(true);
        hideLoginError();

        axios
            .post('/login', {
                username: username,
                password: password,
            })
            .then(function (response) {
                console.log(response);

                // Store in session
                const token = response.data.message;
                window.sessionStorage.peer_token = token;

                // HOST_USERS displayname, enforced by the server on join
                loginDisplayName = response.data.displayname || username;

                const tokenInUrl = response.data.tokenInUrl || undefined;

                // Redirect to room if specified in URL
                if (room) {
                    window.location.href = getJoinUrl(room, roomPath, token, tokenInUrl);
                    return;
                }
                // Redirect to room if specified in path
                if (roomPath && roomPath !== 'login') {
                    window.location.href = getJoinUrl(room, roomPath, token, tokenInUrl);
                    return;
                }

                // User (limited rooms)
                const allowedRooms = response.data.allowedRooms;
                if (allowedRooms && !allowedRooms.includes('*')) {
                    console.log('User detected with limited join room access!', allowedRooms);
                    allowedRooms.forEach((room) => {
                        const option = document.createElement('option');
                        option.value = room;
                        option.text = room;
                        selectRoom.appendChild(option);
                    });
                    // Hide random button for limited users
                    if (generateRoomBtn) generateRoomBtn.style.display = 'none';
                    showJoinRoomForm();
                    return;
                }

                // Admin (all rooms)
                if (allowedRooms && allowedRooms.includes('*')) {
                    console.log('User detected with admin access!', allowedRooms);
                    selectRoom.innerHTML = '';
                    const input = document.createElement('input');
                    input.type = 'text';
                    input.id = 'customRoomInput';
                    setTranslatedAttribute(input, 'placeholder', 'Enter room name', 'labels');
                    input.className = 'form-input';
                    input.maxLength = 32;
                    selectRoom.parentNode.insertBefore(input, selectRoom);
                    selectRoom.style.display = 'none';
                    // Show random button for admin
                    if (generateRoomBtn) generateRoomBtn.style.display = 'block';
                    // Join uses the custom input + token
                    joinSelectRoomBtn.onclick = () => {
                        const roomName = filterXSS(document.getElementById('customRoomInput').value);
                        if (roomName) {
                            window.localStorage.peer_name = loginDisplayName;
                            window.location.href =
                                '/join/?room=' +
                                encodeURIComponent(roomName) +
                                '&token=' +
                                encodeURIComponent(window.sessionStorage.peer_token);
                        } else {
                            highlightEmpty(document.getElementById('customRoomInput'));
                        }
                    };
                    showJoinRoomForm();
                    return;
                }

                const sessionRoom = window.sessionStorage.roomID;
                window.location.href = room
                    ? '/logged?room=' + encodeURIComponent(room)
                    : sessionRoom
                      ? '/logged?room=' + encodeURIComponent(sessionRoom)
                      : '/logged';
                return;
            })
            .catch(function (error) {
                console.error(error);
                setLoginLoading(false);
                if (error.response && error.response.status === 429) {
                    const msg =
                        error.response.data?.message ||
                        window.i18n?.t('Too many login attempts. Please try again later.', 'labels') ||
                        'Too many login attempts. Please try again later.';
                    showLoginError(msg);
                } else {
                    showLoginError(
                        window.i18n?.t('Invalid credentials. Please try again.', 'labels') ||
                            'Invalid credentials. Please try again.'
                    );
                }
            });
        return;
    }
    if (!username && !password) {
        highlightEmpty(usernameInput);
        highlightEmpty(passwordInput);
        return;
    }
    if (!username) {
        highlightEmpty(usernameInput);
        return;
    }
    if (!password) {
        highlightEmpty(passwordInput);
        return;
    }
}

function highlightEmpty(input) {
    const group = input.closest('.login-input-group');
    if (!group) return;
    group.classList.remove('input-error');
    void group.offsetWidth; // force reflow to restart animation
    group.classList.add('input-error');
    input.focus();
    function clearError() {
        group.classList.remove('input-error');
        input.removeEventListener('input', clearError);
        input.removeEventListener('change', clearError);
        input.removeEventListener('blur', clearError);
    }
    input.addEventListener('input', clearError);
    input.addEventListener('change', clearError);
    input.addEventListener('blur', clearError);
}

function showLoginError(msg) {
    const el = document.getElementById('loginError');
    const text = document.getElementById('loginErrorText');
    if (!el || !text) return;
    text.textContent = msg;
    el.classList.add('show');
}

function hideLoginError() {
    const el = document.getElementById('loginError');
    if (el) el.classList.remove('show');
}

function join() {
    const username = filterXSS(document.getElementById('username').value);
    const roomId = filterXSS(document.getElementById('selectRoom').value);
    window.localStorage.peer_name = filterXSS(loginDisplayName || username);
    window.location.href =
        '/join/?room=' + encodeURIComponent(roomId) + '&token=' + encodeURIComponent(window.sessionStorage.peer_token);
}

function getUUID4() {
    return ([1e7] + -1e3 + -4e3 + -8e3 + -1e11).replace(/[018]/g, (c) =>
        (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)
    );
}
