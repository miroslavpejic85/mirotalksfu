'use strict';

class Transcription {
    constructor() {
        this.languages = [
            ['Afrikaans', ['af-ZA']],
            ['Bahasa Indonesia', ['id-ID']],
            ['Bahasa Melayu', ['ms-MY']],
            ['Català', ['ca-ES']],
            ['Čeština', ['cs-CZ']],
            ['Deutsch', ['de-DE']],
            [
                'English',
                ['en-AU', 'Australia'],
                ['en-CA', 'Canada'],
                ['en-IN', 'India'],
                ['en-NZ', 'New Zealand'],
                ['en-ZA', 'South Africa'],
                ['en-GB', 'United Kingdom'],
                ['en-US', 'United States'],
                ['en-NG', 'Nigeria'],
                ['en-GH', 'Ghana'],
                ['en-KE', 'Kenya'],
            ],
            [
                'Español',
                ['es-AR', 'Argentina'],
                ['es-BO', 'Bolivia'],
                ['es-CL', 'Chile'],
                ['es-CO', 'Colombia'],
                ['es-CR', 'Costa Rica'],
                ['es-EC', 'Ecuador'],
                ['es-SV', 'El Salvador'],
                ['es-ES', 'España'],
                ['es-US', 'Estados Unidos'],
                ['es-GT', 'Guatemala'],
                ['es-HN', 'Honduras'],
                ['es-MX', 'México'],
                ['es-NI', 'Nicaragua'],
                ['es-PA', 'Panamá'],
                ['es-PY', 'Paraguay'],
                ['es-PE', 'Perú'],
                ['es-PR', 'Puerto Rico'],
                ['es-DO', 'República Dominicana'],
                ['es-UY', 'Uruguay'],
                ['es-VE', 'Venezuela'],
            ],
            ['Euskara', ['eu-ES']],
            ['Français', ['fr-FR']],
            ['Galego', ['gl-ES']],
            ['Hrvatski', ['hr_HR']],
            ['IsiZulu', ['zu-ZA']],
            ['Íslenska', ['is-IS']],
            ['Italiano', ['it-IT', 'Italia'], ['it-CH', 'Svizzera']],
            ['Magyar', ['hu-HU']],
            ['Nederlands', ['nl-NL']],
            ['Norsk bokmål', ['nb-NO']],
            ['Polski', ['pl-PL']],
            ['Português', ['pt-BR', 'Brasil'], ['pt-PT', 'Portugal']],
            ['Română', ['ro-RO']],
            ['Slovenčina', ['sk-SK']],
            ['Suomi', ['fi-FI']],
            ['Svenska', ['sv-SE']],
            ['Türkçe', ['tr-TR']],
            ['български', ['bg-BG']],
            ['Pусский', ['ru-RU']],
            ['Српски', ['sr-RS']],
            ['한국어', ['ko-KR']],
            [
                '中文',
                ['cmn-Hans-CN', '普通话 (中国大陆)'],
                ['cmn-Hans-HK', '普通话 (香港)'],
                ['cmn-Hant-TW', '中文 (台灣)'],
                ['yue-Hant-HK', '粵語 (香港)'],
            ],
            ['日本語', ['ja-JP']],
            ['Lingua latīna', ['la']],
            ['Tiếng Việt', ['vi-VN']],
        ];
        this.speechTranscription = window.SpeechRecognition || window.webkitSpeechRecognition;
        this.isTranscriptionSupported = false;
        this.transcriptionRunning = false;
        this.transcription;
        this.transcripts = [];
        this.isBgTransparent = false;
        this.isPinned = false;
        this.slideOutTimer = null;
        this.isHidden = true;
        this.isPersistentMode = true; // Prevent stopping due to extended periods of silence
        this.isPersistent = false;
        this.showOnMessage = true;
        this.sendToAll = true;
        // Whisper (server-side) transcription
        this.whisper = new WhisperTranscription(this);
    }

    isSupported() {
        return Boolean(this.speechTranscription);
    }

    init() {
        if (this.isSupported()) {
            this.handleLanguages();

            this.transcription = new this.speechTranscription();
            this.transcription.maxAlternatives = 1;
            this.transcription.continuous = true;
            this.transcription.lang = transcriptionDialect.value;

            this.transcription.onstart = function () {
                console.log('Transcription started');
                hide(transcriptionSpeechStart);
                show(transcriptionSpeechStop);
                setColor(transcriptionSpeechStatus, 'var(--state-on)');
                !transcription.isPersistentMode
                    ? userLog('info', 'Transcription started', 'top-end')
                    : (transcription.isPersistent = true);
            };

            this.transcription.onresult = (e) => {
                // Skip capturing while the microphone is off.
                if (this.isAudioOff()) return;
                const current = e.resultIndex;
                const transcript = e.results[current][0].transcript;
                const transcriptionData = {
                    type: 'transcript',
                    room_id: room_id,
                    peer_name: peer_name,
                    peer_avatar: peer_avatar,
                    text_data: transcript,
                    time_stamp: new Date(),
                    broadcast: true,
                };
                if (transcript) {
                    this.sendTranscript(transcriptionData);
                    this.handleTranscript(transcriptionData);
                }
            };

            this.transcription.onaudiostart = () => {
                console.log('Transcription start to capture your voice');
            };

            this.transcription.onaudioend = () => {
                console.log('Transcription stop to capture your voice');
            };

            this.transcription.onerror = function (event) {
                console.error('Transcription error', event.error);
                if (!transcription.isPersistent || !transcription.isPersistentMode)
                    userLog('error', `Transcription error ${event.error}`, 'top-end', 6000);
            };

            this.transcription.onend = function () {
                console.log('Transcription stopped');
                hide(transcriptionSpeechStop);
                show(transcriptionSpeechStart);
                setColor(transcriptionSpeechStatus, 'var(--ink)');
                // Prevent stopping in the absence of speech...
                if (
                    transcription.isPersistentMode &&
                    transcription.isPersistent &&
                    transcription.transcriptionRunning
                ) {
                    setTimeout(() => {
                        transcription.start();
                    }, 2000);
                } else {
                    transcription.isPersistent = false;
                    userLog('info', 'Transcription stopped', 'top-end');
                }
            };

            this.isTranscriptionSupported = true;
            console.info('This Browser support Transcription');
        } else {
            console.warn(
                'This browser not support Transcription, check out supported browsers: https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API#browser_compatibility'
            );
        }
        this.updateSelectorsVisibility();
    }

    sendTranscript(transcriptionData) {
        if (!this.sendToAll) return;
        if (rc.thereAreParticipants()) {
            //console.log('TRANSCRIPTION SEND', transcriptionData);
            rc.emitCmd(transcriptionData);
        }
    }

    showTranscriptionEmptyNoticeIfNoTranscriptions() {
        const transcriptions = transcriptionChat.querySelectorAll('.msg-transcription-text');
        transcriptions.length === 0
            ? transcriptionEmptyNotice.classList.remove('hidden')
            : transcriptionEmptyNotice.classList.add('hidden');
    }

    handleTranscript(transcriptionData) {
        console.log('TRANSCRIPTION TEXT', transcriptionData.text_data);

        // Raw values for the panel, which renders them as text (textContent), never as HTML
        const raw_name = String(transcriptionData.peer_name ?? '');
        const raw_text = String(transcriptionData.text_data ?? '');

        transcriptionData.text_data = filterXSS(transcriptionData.text_data);
        transcriptionData.peer_name = filterXSS(transcriptionData.peer_name);

        const { peer_name, peer_avatar, text_data } = transcriptionData;
        const time_stamp = rc.getTimeNow();

        const avatar_image =
            peer_avatar && rc.isValidAvatarURL(peer_avatar)
                ? peer_avatar
                : rc.isValidEmail(peer_name)
                  ? rc.genGravatar(peer_name)
                  : rc.genAvatarSvg(peer_name, 32);

        if (this.isHidden) {
            if (this.showOnMessage) {
                this.toggle({ isAutomatic: true });
            } else {
                this.handleTranscriptionPopup(transcriptionData);
            }
        }

        // Build with DOM APIs: peer-supplied values must never be parsed as HTML (attribute breakout XSS)
        const msg = document.createElement('div');
        msg.className = 'msg-transcription left-msg-transcription';
        const img = document.createElement('img');
        img.className = 'msg-transcription-img';
        img.src = avatar_image;
        const bubble = document.createElement('div');
        bubble.className = 'msg-transcription-bubble';
        const info = document.createElement('div');
        info.className = 'msg-transcription-info';
        const infoName = document.createElement('div');
        infoName.className = 'msg-transcription-info-name';
        infoName.textContent = `${raw_name} : ${time_stamp}`;
        const text = document.createElement('div');
        text.className = 'msg-transcription-text';
        text.textContent = raw_text;
        info.appendChild(infoName);
        bubble.append(info, text);
        msg.append(img, bubble);
        transcriptionChat.appendChild(msg);
        transcriptionChat.scrollTop += 500;

        this.transcripts.push({
            time: time_stamp,
            name: peer_name,
            caption: text_data,
        });

        this.showTranscriptionEmptyNoticeIfNoTranscriptions();
        rc.sound('transcript');
    }

    handleTranscriptionPopup(transcriptionData, duration = 5000) {
        const transcriptionDisplay = document.createElement('div');
        transcriptionDisplay.className = 'animate__animated animate__fadeInUp';
        transcriptionDisplay.style.padding = '10px';
        transcriptionDisplay.style.fontSize = '1rem';
        transcriptionDisplay.style.color = '#FFF';
        transcriptionDisplay.style.backgroundColor = 'rgba(0, 0, 0, 0.5)';
        transcriptionDisplay.style.borderRadius = '10px';
        transcriptionDisplay.innerText = `${transcriptionData.peer_name}: ${transcriptionData.text_data}`;
        transcriptionPopup.appendChild(transcriptionDisplay);
        setTimeout(() => {
            transcriptionDisplay.remove();
        }, duration);
    }

    /**
     * Open or close the transcription panel
     * @param {object} options
     * @param {boolean} options.isAutomatic opened by a new transcript: it floats if another panel is docked
     */
    toggle({ isAutomatic = false } = {}) {
        rc.clearAutoUnpinnedPanel('transcription');
        // a pinned panel slides away while the video grid glides back; it is hidden when done
        const slideOut = !this.isHidden && this.isPinned && rc.canSidePanelSlideOut();
        const reopened = this.cancelSlideOut();
        if (this.isHidden || reopened) {
            this.center();
            transcriptionRoom.style.display = 'block';
            if (!rc.isRestoringSidePanel) rc.sound('open');
            this.isHidden = false;
        } else {
            if (!slideOut) transcriptionRoom.style.display = 'none';
            this.isHidden = true;
        }

        if (this.isPinned) this.unpinned(slideOut);

        const isKeptFloating = isAutomatic && rc.isAnyPanelPinned();
        if (!rc.isMobileDevice && !this.isHidden && rc.canBePinned() && !isKeptFloating) {
            this.pinned();
        }
        if (this.isHidden) rc.releaseSidePanel('transcription');

        resizeTranscriptionRoom(true);
    }

    /**
     * Cancel a pending slide-out (e.g. transcription re-opened while it is closing)
     * @returns {boolean} true if a slide-out was pending
     */
    cancelSlideOut() {
        if (!this.slideOutTimer) return false;
        clearTimeout(this.slideOutTimer);
        this.slideOutTimer = null;
        this.finishUnpinned();
        return true;
    }

    toggleBg() {
        this.isBgTransparent = !this.isBgTransparent;
        const transcriptionContainer = document.querySelector('.transcription-room');
        if (this.isBgTransparent) {
            document.documentElement.style.setProperty('--trx-bg', 'rgba(0, 0, 0, 0.200)');
            if (transcriptionContainer) {
                transcriptionContainer.style.backdropFilter = 'blur(12px)';
                transcriptionContainer.style.webkitBackdropFilter = 'blur(12px)';
            }
        } else {
            setTheme();
            if (transcriptionContainer) {
                transcriptionContainer.style.backdropFilter = 'none';
                transcriptionContainer.style.webkitBackdropFilter = 'none';
            }
        }
    }

    maximize() {
        hide(transcriptionMaxBtn);
        show(transcriptionMinBtn);
        this.center();
        document.documentElement.style.setProperty('--transcription-width', '100%');
        document.documentElement.style.setProperty('--transcription-height', '100%');
        transcriptionRoom.classList.remove('chat-maximize-in');
        void transcriptionRoom.offsetWidth;
        transcriptionRoom.classList.add('chat-maximize-in');
    }

    minimize() {
        hide(transcriptionMinBtn);
        show(transcriptionMaxBtn);
        if (this.isPinned) {
            this.pinned();
            transcriptionRoom.classList.remove('panel-slide-in', 'chat-dock-in');
            void transcriptionRoom.offsetWidth;
            transcriptionRoom.classList.add('chat-dock-in');
        } else {
            this.center();
            document.documentElement.style.setProperty('--transcription-width', '420px');
            document.documentElement.style.setProperty('--transcription-height', '680px');
            transcriptionRoom.classList.remove('chat-minimize-in');
            void transcriptionRoom.offsetWidth;
            transcriptionRoom.classList.add('chat-minimize-in');
        }
    }

    center() {
        transcriptionRoom.classList.remove('panel-slide-in', 'chat-maximize-in', 'chat-minimize-in', 'chat-dock-in');
        transcriptionRoom.style.right = null;
        transcriptionRoom.style.position = 'fixed';
        transcriptionRoom.style.transform = 'translate(-50%, -50%)';
        transcriptionRoom.style.top = '50%';
        transcriptionRoom.style.left = '50%';
    }

    togglePinUnpin() {
        this.isPinned ? this.unpinned() : this.pinned();
        rc.clearAutoUnpinnedPanel('transcription');
        if (!this.isPinned) rc.releaseSidePanel('transcription');
        rc.sound('click');
    }

    isPin() {
        return this.isPinned;
    }

    setPinControlState(isActive) {
        transcriptionTogglePinBtn.classList.toggle('is-active', isActive);
        transcriptionTogglePinBtn.setAttribute('aria-pressed', String(isActive));
    }

    pinned() {
        rc.takeSidePanel('transcription');
        animateVideoLayout();
        if (!rc.isVideoPinned) {
            rc.videoMediaContainer.style.top = 0;
            rc.videoMediaContainer.style.width = '75%';
            rc.videoMediaContainer.style.height = '100%';
        }
        this.pin();
        this.isPinned = true;
        rc.refreshVideoPinLayout();
        this.setPinControlState(true);
        resizeVideoMedia();
        transcriptionRoom.style.resize = 'none';
        if (!rc.isMobileDevice) rc.makeUnDraggable(transcriptionRoom, transcriptionHeader);
    }

    pin() {
        transcriptionRoom.style.position = 'absolute';
        transcriptionRoom.style.top = 0;
        transcriptionRoom.style.right = 0;
        transcriptionRoom.style.left = null;
        transcriptionRoom.style.transform = null;
        document.documentElement.style.setProperty('--transcription-width', '25%');
        document.documentElement.style.setProperty('--transcription-height', '100%');
        transcriptionRoom.classList.remove('panel-slide-in', 'chat-dock-in');
        void transcriptionRoom.offsetWidth;
        transcriptionRoom.classList.add('panel-slide-in');
    }

    unpinned(slideOut = false) {
        animateVideoLayout();
        if (!rc.isVideoPinned) {
            rc.videoMediaContainer.style.top = 0;
            rc.videoMediaContainer.style.right = null;
            rc.videoMediaContainer.style.width = '100%';
            rc.videoMediaContainer.style.height = '100%';
        }
        this.isPinned = false;
        rc.refreshVideoPinLayout();
        this.setPinControlState(false);
        resizeVideoMedia();
        if (slideOut) {
            // keep the pinned look while the panel slides away, then finish (and hide it)
            transcriptionRoom.classList.remove('panel-slide-in');
            transcriptionRoom.classList.add('panel-slide-out');
            this.slideOutTimer = setTimeout(() => {
                this.slideOutTimer = null;
                this.finishUnpinned();
                if (this.isHidden) transcriptionRoom.style.display = 'none';
            }, PANEL_SLIDE_OUT_MS);
            return;
        }
        this.finishUnpinned();
    }

    /**
     * Restore the floating (unpinned) transcription panel
     */
    finishUnpinned() {
        transcriptionRoom.classList.remove('panel-slide-in', 'panel-slide-out');
        document.documentElement.style.setProperty('--transcription-width', '420px');
        document.documentElement.style.setProperty('--transcription-height', '680px');
        hide(transcriptionMinBtn);
        show(transcriptionMaxBtn);
        this.center();
        resizeTranscriptionRoom(true);
        transcriptionRoom.style.resize = 'both';
        if (!rc.isMobileDevice) rc.makeDraggable(transcriptionRoom, transcriptionHeader);
    }

    save() {
        if (this.transcripts.length != 0) {
            const a = document.createElement('a');
            a.href = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(this.transcripts, null, 1));
            a.download = getDataTimeString() + room_id + '-TRANSCRIPTIONS.txt';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            rc.sound('download');
        } else {
            userLog('info', "There isn't transcriptions to save", 'top-end');
        }
    }

    delete() {
        if (this.transcripts.length != 0) {
            Swal.fire({
                background: swalBackground,
                position: 'center',
                title: 'Clear all transcripts?',
                imageUrl: image.delete,
                ...swalDestructiveOptions(),
                confirmButtonText: 'Clear transcripts',
                cancelButtonText: 'Cancel',
                showClass: { popup: 'animate__animated animate__fadeInDown' },
                hideClass: { popup: 'animate__animated animate__fadeOutUp' },
            }).then((result) => {
                if (result.isConfirmed) {
                    const transcriptions = transcriptionChat.querySelectorAll('.msg-transcription');
                    transcriptions.forEach((transcription) => transcriptionChat.removeChild(transcription));

                    this.transcripts = [];

                    this.showTranscriptionEmptyNoticeIfNoTranscriptions();
                    rc.sound('delete');
                }
            });
        } else {
            userLog('info', "There isn't transcriptions to delete", 'top-end');
        }
    }

    updateCountry() {
        for (let i = transcriptionDialect.options.length - 1; i >= 0; i--) {
            transcriptionDialect.remove(i);
        }
        let list = this.languages[transcriptionLanguage.selectedIndex];
        for (let i = 1; i < list.length; i++) {
            transcriptionDialect.options.add(new Option(list[i][1], list[i][0]));
        }
        const dialectField = transcriptionDialect.closest('.transcription-select-field');
        dialectField?.classList.toggle('hidden', list[1].length === 1);
    }

    handleLanguages() {
        for (let i = 0; i < this.languages.length; i++) {
            transcriptionLanguage.options[i] = new Option(this.languages[i][0], i);
        }

        transcriptionLanguage.selectedIndex = 6;
        this.updateCountry();

        transcriptionDialect.selectedIndex = 6;
        transcriptionLanguage.onchange = () => {
            this.updateCountry();
        };
    }

    handleTranscriptionAll(cmd) {
        const { peer_name, transcriptionLanguageIndex, transcriptionDialectIndex } = cmd.data;

        if (!this.speechTranscription) {
            hide(transcriptionFooter);
            rc.msgPopup(
                'info',
                `${peer_name} wants to start transcriptions for this session, but your browser does not support it. Please use a Chromium-based browser like Google Chrome, Microsoft Edge, or Brave.`
            );
            return;
        }

        if (this.transcriptionRunning || !BUTTONS.main.transcriptionButton) return;

        Swal.fire({
            allowOutsideClick: false,
            allowEscapeKey: false,
            showCancelButton: true,
            background: swalBackground,
            position: 'center',
            imageUrl: image.transcription,
            title: 'Start Transcription',
            text: `${peer_name} wants to start the transcriptions for this session. Would you like to enable them?`,
            confirmButtonText: 'Enable transcription',
            cancelButtonText: 'Not now',
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        }).then((result) => {
            if (result.isConfirmed) {
                if (this.isHidden) {
                    this.toggle();
                }
                if (!this.transcriptionRunning) {
                    transcriptionLanguage.selectedIndex = transcriptionLanguageIndex;
                    this.updateCountry();
                    transcriptionDialect.selectedIndex = transcriptionDialectIndex;
                    transcription.start(true);
                }
            }
        });
    }

    startAll() {
        if (!this.transcriptionRunning) {
            transcription.start(true);
        }
        rc.emitCmd({
            type: 'transcriptionAll',
            broadcast: true,
            data: {
                peer_id: rc.peer_id,
                peer_name: rc.peer_name,
                peer_avatar: rc.peer_avatar,
                transcriptionLanguageIndex: transcriptionLanguage.selectedIndex,
                transcriptionDialectIndex: transcriptionDialect.selectedIndex,
            },
        });
    }

    start(notifyIfAudioOff = false) {
        // Transcription can only capture speech when the microphone is on.
        if (notifyIfAudioOff && this.isAudioOff()) {
            this.confirmStartWithAudioOff();
            return;
        }
        this.doStart();
    }

    doStart() {
        if (this.whisper.mode) {
            this.whisper.start();
            return;
        }
        try {
            this.transcriptionRunning = true;
            this.transcription.lang = transcriptionDialect.value;
            this.selectDisabled(true);
            this.transcription.start();
        } catch (error) {
            this.transcriptionRunning = false;
            userLog('error', `Transcription start error ${error.message}`, 'top-end', 6000);
            console.error('Transcription start error', error);
        }
    }

    isAudioOff() {
        return !(rc && rc.peer_info && rc.peer_info.peer_audio === true);
    }

    confirmStartWithAudioOff() {
        Swal.fire({
            allowOutsideClick: false,
            background: swalBackground,
            position: 'center',
            imageUrl: image.transcription,
            title: 'Your microphone is off',
            text: 'Transcription needs your microphone on to capture your speech. Turn it on to start transcribing.',
            showCancelButton: true,
            confirmButtonText: 'Turn on microphone',
            cancelButtonText: 'Cancel',
            showClass: { popup: 'animate__animated animate__fadeInDown' },
            hideClass: { popup: 'animate__animated animate__fadeOutUp' },
        }).then((result) => {
            if (result.isConfirmed) {
                if (typeof startAudioButton !== 'undefined' && startAudioButton) {
                    startAudioButton.click();
                }
                this.doStart();
            }
        });
    }

    isRunning() {
        return this.transcriptionRunning || !!this.whisper.active;
    }

    stop() {
        if (this.whisper.mode) {
            this.whisper.stop();
            return;
        }
        this.transcriptionRunning = false;
        this.isPersistent = false;
        this.selectDisabled(false);
        this.transcription.stop();
    }

    selectDisabled(disabled = false) {
        transcriptionLanguage.disabled = disabled;
        transcriptionDialect.disabled = disabled;
        transcriptWhisperMode.disabled = disabled;
    }

    updateSelectorsVisibility() {
        const hideSelectors = this.whisper.mode || !this.isSupported();
        const languageControls = transcriptionLanguage.closest('.transcription-language-controls');
        languageControls?.classList.toggle('hidden', hideSelectors);
        transcriptionFooter.classList.toggle('is-selectorless', hideSelectors);
    }
}
