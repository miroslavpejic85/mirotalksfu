'use strict';

require('should');

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM } = require('jsdom');

const templateSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'RoomTemplate.js'), 'utf8');

describe('prejoin mobile audio guidance', () => {
    const roomSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'Room.js'), 'utf8');
    const guidanceSource = roomSource.slice(
        roomSource.indexOf('function showMobileAudioGuidance('),
        roomSource.indexOf('function handleAudio()')
    );
    let document;
    let timers;

    function showGuidance(overrides = {}) {
        const context = vm.createContext({
            document,
            isMobileDevice: true,
            isEnumerateAudioDevices: true,
            BUTTONS: { main: { startAudioButton: true } },
            parserResult: { os: { name: 'iOS' } },
            setTimeout: (fn, ms) => timers.push({ fn, ms, cleared: false }) - 1,
            clearTimeout: (id) => {
                if (timers[id]) timers[id].cleared = true;
            },
            ...overrides,
        });
        vm.runInContext(guidanceSource, context);
        context.showMobileAudioGuidance();
    }

    beforeEach(() => {
        timers = [];
        const dom = new JSDOM(
            '<div id="initUser"><div class="initComands"><select id="initMicrophoneSelect"></select><select id="initSpeakerSelect"></select></div></div>'
        );
        document = dom.window.document;
    });

    it('shows a separate, accessible popup without duplicating it', () => {
        showGuidance();
        showGuidance();
        const popup = document.getElementById('mobileAudioGuidance');
        popup.parentElement.should.equal(document.body);
        popup.className.should.equal('mic-guidance-popup');
        popup.getAttribute('role').should.equal('status');
        popup.querySelector('i').getAttribute('aria-hidden').should.equal('true');
        popup.textContent.should.containEql('iOS controls audio routing.');
        (document.getElementById('initUser').querySelector('#mobileAudioGuidance') === null).should.be.true();
        document.querySelectorAll('#mobileAudioGuidance').length.should.equal(1);
    });

    it('can be dismissed with the close button before the auto-close timer', () => {
        showGuidance();
        const closeButton = document.querySelector('#mobileAudioGuidance .mic-guidance-close');
        closeButton.getAttribute('aria-label').should.equal('Close');
        closeButton.click();
        document.querySelectorAll('#mobileAudioGuidance').length.should.equal(0);
        timers.length.should.equal(1);
        timers[0].cleared.should.be.true();
    });

    it('auto-closes after 6 seconds with a matching progress bar', () => {
        showGuidance();
        const progressBar = document.querySelector('#mobileAudioGuidance .mic-guidance-progress');
        progressBar.style.animationDuration.should.equal('6000ms');
        timers.length.should.equal(1);
        timers[0].ms.should.equal(6000);
        timers[0].fn();
        document.querySelectorAll('#mobileAudioGuidance').length.should.equal(0);
    });

    it('uses reconnection guidance on Android', () => {
        showGuidance({ parserResult: { os: { name: 'Android' } } });
        document.getElementById('mobileAudioGuidance').textContent.should.containEql('disconnect and reconnect it.');
    });

    for (const [scenario, overrides] of Object.entries({
        desktop: { isMobileDevice: false },
        'disabled audio controls': { BUTTONS: { main: { startAudioButton: false } } },
        'unavailable microphone access': { isEnumerateAudioDevices: false },
    })) {
        it(`does not show guidance with ${scenario}`, () => {
            showGuidance(overrides);
            document.querySelectorAll('#mobileAudioGuidance').length.should.equal(0);
        });
    }
});

describe('test-RoomTemplates', () => {
    let renderRoomTemplate;
    let document;

    beforeEach(() => {
        const dom = new JSDOM('<!doctype html><html><body></body></html>');
        document = dom.window.document;

        const context = vm.createContext({ document, module: {}, exports: {} });
        vm.runInContext(templateSource, context);
        renderRoomTemplate = context.renderRoomTemplate;
    });

    it('preserves empty string attributes used by placeholder options', () => {
        const template = document.createElement('template');
        template.id = 'breakoutRoomOptionTemplate';
        template.innerHTML = '<option data-template-attr-value="value" data-template-text="label"></option>';
        document.body.appendChild(template);

        const rendered = renderRoomTemplate('breakoutRoomOptionTemplate', {
            text: { label: 'Not assigned' },
            attrs: { value: '' },
        });

        const select = document.createElement('select');
        select.innerHTML = rendered;
        select.value.should.equal('');
        select.options.length.should.equal(1);
        select.options[0].textContent.should.equal('Not assigned');
        select.options[0].getAttribute('value').should.equal('');
    });

    it('still renders non-empty attributes normally', () => {
        const template = document.createElement('template');
        template.id = 'participantTemplate';
        template.innerHTML = '<div data-template-attr-data-peer-id="peerId" data-template-text="peerName"></div>';
        document.body.appendChild(template);

        const rendered = renderRoomTemplate('participantTemplate', {
            text: { peerName: 'Alice' },
            attrs: { peerId: 'peer-1' },
        });

        const wrapper = document.createElement('div');
        wrapper.innerHTML = rendered;

        wrapper.firstElementChild.textContent.should.equal('Alice');
        wrapper.firstElementChild.getAttribute('data-peer-id').should.equal('peer-1');
    });
});

describe('breakout room card', () => {
    it('never runs a room id as code when Join or Message is clicked', () => {
        const roomHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'views', 'Room.html'), 'utf8');
        const roomSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'Room.js'), 'utf8');
        const start = roomHtml.indexOf('<template id="breakoutRoomCardTemplate">');
        const template = roomHtml.slice(start, roomHtml.indexOf('</template>', start) + '</template>'.length);
        const cardStart = roomSource.indexOf("renderRoomTemplate('breakoutRoomCardTemplate'");
        const cardCall = roomSource.slice(cardStart, roomSource.indexOf('});', cardStart) + 2);

        const { window } = new JSDOM(`${template}<div id="list"></div>`, { runScripts: 'dangerously' });
        window.eval(`${templateSource}\nwindow.renderRoomTemplate = renderRoomTemplate;`);
        window.eval(`
            var calls = [], hacked = false;
            function presenterJoinBreakoutRoom(id) { calls.push(['join', id]); }
            function broadcastToBreakoutRooms(id) { calls.push(['message', id]); }
            function renderCard(room) {
                const idx = 0, peerCount = 0, displayName = 'Help Room', durationDisplay = '', activeClass = '';
                const nameId = 'n', countId = 'c', durationId = 'd';
                document.getElementById('list').innerHTML = ${cardCall};
            }
        `);

        const id = `main_breakout_');hacked=true;//"><img src=x onerror=hacked=true>_breakout_Help Room`;
        window.renderCard({ id });
        window.document.querySelector('.breakout-room-join-btn').click();
        window.document.querySelector('.breakout-room-msg-btn').click();

        window.hacked.should.be.false();
        window.document.querySelectorAll('#list img').length.should.equal(0);
        JSON.stringify(window.calls).should.equal(
            JSON.stringify([
                ['join', id],
                ['message', id],
            ])
        );
    });
});
