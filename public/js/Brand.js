'use strict';

const brandDataKey = 'brandData';
const brandData = window.sessionStorage.getItem(brandDataKey);

const title = document.getElementById('title');
const icon = document.getElementById('icon');
const appleTouchIcon = document.getElementById('appleTouchIcon');
const newRoomTitle = document.getElementById('newRoomTitle');
const newRoomDescription = document.getElementById('newRoomDescription');

const description = document.getElementById('description');
const keywords = document.getElementById('keywords');

const appTitle = document.getElementById('appTitle');
const appDescription = document.getElementById('appDescription');
const joinDescription = document.getElementById('joinDescription');
const joinRoomBtn = document.getElementById('joinRoomButton');
const customizeRoomBtn = document.getElementById('customizeRoomButton');
const joinLastLabel = document.getElementById('joinLastLabel');

const topSponsors = document.getElementById('topSponsors');
const landingAbout = document.getElementById('about');
const faq = document.getElementById('faq');
const navAboutLink = document.getElementById('navAboutLink');
const navFaqLink = document.getElementById('navFaqLink');
const features = document.getElementById('features');
const teams = document.getElementById('teams');
const tryEasier = document.getElementById('tryEasier');
const poweredBy = document.getElementById('poweredBy');
const sponsors = document.getElementById('sponsors');
const pastSponsors = document.getElementById('pastSponsors');
const advertisers = document.getElementById('advertisers');
const pricing = document.getElementById('pricing');
const navPricingLink = document.getElementById('navPricingLink');
const supportUs = document.getElementById('supportUs');
const navSupportLink = document.getElementById('navSupportLink');
const footer = document.getElementById('footer');
const navGithubLink = document.getElementById('navGithubLink');
const appSwitcher = document.getElementById('appSwitcher');

const waitingRoomHeading = document.getElementById('waitingRoomHeading');
const waitingRoomDescription = document.getElementById('waitingRoomDescription');
const waitingRoomStatus = document.getElementById('waitingStatus');
const waitingRoomHostLink = document.getElementById('waitingRoomHostLink');
const waitingRoomLoginLink = document.getElementById('waitingRoomLoginLink');

const loginHeading = document.getElementById('loginHeading');
const loginDescription = document.getElementById('loginDescription');
const loginButton = document.getElementById('loginButton');
//...

// app/src/config.js - ui.brand
let BRAND = {
    app: {
        language: 'en',
        name: 'MiroTalk SFU',
        title: 'MiroTalk SFU<br />Free browser based Real-time video calls.<br />Simple, Secure, Fast.',
        description:
            'Start your next video call with a single click. No download, plug-in, or login is required. Just get straight to talking, messaging, and sharing your screen.',
        joinDescription: 'Pick a room name.<br />How about this one?',
        joinButtonLabel: 'JOIN ROOM',
        customizeButtonLabel: 'CUSTOMIZE ROOM',
        joinLastLabel: 'Your recent room:',
    },
    site: {
        title: 'MiroTalk SFU - Open Source WebRTC Video Conferencing',
        icon: '../images/logo.svg',
        appleTouchIcon: '../images/pwa/apple-touch-icon.png',
        newRoomTitle: 'Pick name. <br />Share URL. <br />Start conference.',
        newRoomDescription:
            "Each room has its disposable URL. Just pick a room name and share your custom URL. It's that easy.",
    },
    meta: {
        description:
            'Build your own Zoom alternative with MiroTalk SFU, an open-source, self-hosted WebRTC platform powered by Mediasoup for scalable video meetings.',
        keywords:
            'webrtc, miro, mediasoup, mediasoup-client, self hosted, voip, sip, real-time communications, chat, messaging, meet, webrtc stun, webrtc turn, webrtc p2p, webrtc sfu, video meeting, video chat, video conference, multi video chat, multi video conference, peer to peer, p2p, sfu, rtc, alternative to, zoom, microsoft teams, google meet, jitsi, meeting',
    },
    html: {
        topSponsors: true,
        landingAbout: true,
        faq: true,
        features: true,
        teams: true,
        tryEasier: true,
        poweredBy: true,
        sponsors: true,
        pastSponsors: true,
        advertisers: true,
        supportUs: true,
        footer: true,
        version: true,
        appSwitcher: false,
        snow: true,
    },
    appSwitcher: {
        domain: 'mirotalk.com',
        apps: 'sfu,p2p,c2c,bro,cme,cloud',
        urls: {},
        docsUrl: 'https://docs.mirotalk.com/',
    },
    whoAreYou: {
        title: 'MiroTalk SFU - Waiting for host to start the meeting',
        waitingRoomHeading: 'Waiting for host...',
        waitingRoomDescription:
            "The meeting hasn't started yet.<br />You'll join automatically when the host opens the room.",
        waitingRoomStatus: 'Checking room status...',
        waitingRoomReady: 'Room is ready! Joining...',
        waitingRoomWaiting: 'Waiting for host to start the meeting...',
        waitingRoomHostLink: 'Are you the host?',
        waitingRoomLoginLink: 'Login here',
        waitingRoomElapsedJust: 'Just started waiting',
        waitingRoomElapsedMinutes: 'Waiting for {minutes}',
        waitingRoomSongUrl: '',
    },
    login: {
        heading: 'Welcome back',
        description: 'Enter your credentials to continue.',
        buttonLabel: 'Login',
    },
    about: {
        imageUrl: '../images/mirotalk-logo.gif',
        title: '<strong>WebRTC SFU v3.2.35</strong>',
        html: `
            <div class="about-content">
                <p class="about-description">
                    Self-hosted group video meetings with scalable WebRTC conferencing.
                </p>
                <a
                    class="about-primary-action"
                    data-umami-event="About button"
                    href="https://docs.mirotalk.com/sites/sfu"
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    <i class="fas fa-info-circle" aria-hidden="true"></i>
                    <span>About</span>
                </a>
                <dl class="about-details">
                    <div>
                        <dt>Author</dt>
                        <dd>
                            <a
                                id="linkedin-button"
                                data-umami-event="Linkedin button"
                                href="https://www.linkedin.com/in/miroslav-pejic-976a07101/"
                                target="_blank"
                                rel="noopener noreferrer"
                            >Miroslav Pejic</a>
                        </dd>
                    </div>
                    <div>
                        <dt>Email</dt>
                        <dd>
                            <a
                                id="email-button"
                                data-umami-event="Email button"
                                href="mailto:miroslav.pejic.85@gmail.com?subject=MiroTalk SFU info"
                            >miroslav.pejic.85@gmail.com</a>
                        </dd>
                    </div>
                </dl>
                <footer class="about-footer">
                    &copy; ${new Date().getFullYear()} MiroTalk SFU. All rights reserved.
                </footer>
            </div>
        `,
    },
    widget: {
        enabled: false,
        roomId: 'support-room',
        theme: 'dark',
        widgetState: 'minimized',
        widgetType: 'support',
        supportWidget: {
            position: 'top-right',
            expertImages: [
                'https://photo.cloudron.pocketsolution.net/uploads/original/95/7d/a5f7f7a2c89a5fee7affda5f013c.jpeg',
            ],
            buttons: {
                audio: true,
                video: true,
                screen: true,
                chat: true,
                join: true,
            },
            checkOnlineStatus: false,
            isOnline: true,
            customMessages: {
                heading: 'Need Help?',
                subheading: 'Get instant support from our expert team!',
                connectText: 'connect in < 5 seconds',
                onlineText: 'We are online',
                offlineText: 'We are offline',
                poweredBy: 'Powered by MiroTalk SFU',
            },
            alert: {
                enabled: false,
                type: 'email',
            },
        },
    },
    //...
};

async function initialize() {
    setCopyrightYear();

    await getBrand();

    customizeSite();

    customizeMetaTags();

    customizeApp();

    customizeWidget();

    customizeWhoAreYou();

    customizeLogin();

    checkBrand();

    // Notify listeners (e.g. I18n.js) that BRAND is fully resolved.
    // The flag covers listeners attached after the event fired (e.g. cached brandData).
    window.brandReady = true;
    document.dispatchEvent(new CustomEvent('brand:ready'));
}

// Footer copyright: the year in the HTML is only a fallback
function setCopyrightYear() {
    const year = new Date().getFullYear();
    document.querySelectorAll('.copyright-year').forEach((element) => (element.textContent = year));
}

async function getBrand() {
    if (brandData) {
        setBrand(JSON.parse(brandData));
    } else {
        try {
            const response = await fetch('/brand', { timeout: 5000 });
            if (!response.ok) {
                throw new Error('Network response was not ok');
            }
            const data = await response.json();
            const serverBrand = data.message;
            if (serverBrand) {
                setBrand(serverBrand);
                console.log('FETCH BRAND SETTINGS', {
                    serverBrand: serverBrand,
                    clientBrand: BRAND,
                });
                window.sessionStorage.setItem(brandDataKey, JSON.stringify(serverBrand));
            } else {
                console.warn('FETCH BRAND SETTINGS - DISABLED');
            }
        } catch (error) {
            console.error('FETCH GET BRAND ERROR', error.message);
        }
    }
}

// BRAND configurations
function setBrand(data) {
    BRAND = mergeBrand(BRAND, data);
    console.log('Set Brand done');
}

function mergeBrand(current, updated) {
    for (const key of Object.keys(updated)) {
        const isObject = (value) => value && typeof value === 'object' && !Array.isArray(value);
        if (!isObject(updated[key]) || !isObject(current[key])) {
            current[key] = updated[key];
        } else {
            mergeBrand(current[key], updated[key]);
        }
    }
    return current;
}

// BRAND check
function checkBrand() {
    !BRAND.html.topSponsors && elementDisplay(topSponsors, false);
    !BRAND.html.landingAbout && elementDisplay(landingAbout, false);
    !BRAND.html.landingAbout && elementDisplay(navAboutLink, false);
    !BRAND.html.faq && elementDisplay(faq, false);
    !BRAND.html.faq && elementDisplay(navFaqLink, false);
    !BRAND.html.features && elementDisplay(features, false);
    !BRAND.html.teams && elementDisplay(teams, false);
    !BRAND.html.tryEasier && elementDisplay(tryEasier, false);
    !BRAND.html.poweredBy && elementDisplay(poweredBy, false);
    !BRAND.html.sponsors && elementDisplay(sponsors, false);
    !BRAND.html.pastSponsors && elementDisplay(pastSponsors, false);
    !BRAND.html.advertisers && elementDisplay(advertisers, false);
    !BRAND.html.supportUs && elementDisplay(pricing, false);
    !BRAND.html.supportUs && elementDisplay(navPricingLink, false);
    !BRAND.html.supportUs && elementDisplay(supportUs, false);
    !BRAND.html.supportUs && elementDisplay(navSupportLink, false);
    !BRAND.html.footer && elementDisplay(footer, false);
    !BRAND.html.footer && elementDisplay(navGithubLink, false);
    if (appSwitcher) {
        appSwitcher.hidden = !BRAND.html.appSwitcher;
        customizeAppSwitcher();
    }
}

// APP SWITCHER customize (attributes work even before AppSwitcher.js upgrades the element)
function customizeAppSwitcher() {
    const { domain, apps, urls, docsUrl } = BRAND.appSwitcher || {};
    if (typeof domain === 'string' && domain.trim()) appSwitcher.setAttribute('domain', domain.trim());
    const appList = Array.isArray(apps) ? apps.join(',') : apps;
    if (typeof appList === 'string' && appList.trim()) appSwitcher.setAttribute('apps', appList);
    if (urls && typeof urls === 'object') appSwitcher.setAttribute('urls', JSON.stringify(urls));
    if (typeof docsUrl === 'string') appSwitcher.setAttribute('docs-url', docsUrl.trim());
}

// ELEMENT display mode
function elementDisplay(element, display, mode = 'block') {
    if (!element) return;
    element.style.display = display ? mode : 'none';
}

// APP customize
function customizeApp() {
    if (appTitle && BRAND.app?.title) {
        appTitle.innerHTML = BRAND.app?.title;
    }
    if (appDescription && BRAND.app?.description) {
        appDescription.textContent = BRAND.app.description;
    }
    if (joinDescription && BRAND.app?.joinDescription) {
        joinDescription.innerHTML = BRAND.app.joinDescription;
    }
    if (joinRoomBtn && BRAND.app?.joinButtonLabel) {
        joinRoomBtn.innerText = BRAND.app.joinButtonLabel;
    }
    if (customizeRoomBtn && BRAND.app?.customizeButtonLabel) {
        customizeRoomBtn.innerText = BRAND.app.customizeButtonLabel;
    }
    if (joinLastLabel && BRAND.app?.joinLastLabel) {
        joinLastLabel.innerText = BRAND.app.joinLastLabel;
    }
}

// WIDGET customize
function customizeWidget() {
    if (BRAND.widget?.enabled) {
        const domain = window.location.host;
        const roomId = BRAND.widget?.roomId || 'support-room';
        const userName = 'guest-' + Math.floor(Math.random() * 10000);
        if (typeof MiroTalkWidget !== 'undefined') {
            new MiroTalkWidget(domain, roomId, userName, BRAND.widget);
        } else {
            console.warn('MiroTalkWidget is not defined in the current context. Please check Widget.js loading.', {
                domain,
                roomId,
                userName,
                widget: BRAND.widget,
            });
        }
    }
}

// SITE metadata
function customizeSite() {
    if (title && BRAND.site?.title) {
        title.textContent = BRAND.site?.title;
    }
    if (icon && BRAND.site?.icon) {
        icon.href = BRAND.site?.icon;
    }
    if (appleTouchIcon && BRAND.site?.appleTouchIcon) {
        appleTouchIcon.href = BRAND.site.appleTouchIcon;
    }
    if (newRoomTitle && BRAND.site?.newRoomTitle) {
        newRoomTitle.innerHTML = BRAND.site?.newRoomTitle;
    }
    if (newRoomDescription && BRAND.site?.newRoomDescription) {
        newRoomDescription.textContent = BRAND.site.newRoomDescription;
    }
}

// SEO metadata
function customizeMetaTags() {
    if (description && BRAND.meta?.description) {
        description.content = BRAND.meta.description;
    }
    if (keywords && BRAND.meta?.keywords) {
        keywords.content = BRAND.meta.keywords;
    }
}

function customizeWhoAreYou() {
    if (waitingRoomHeading && title && BRAND.whoAreYou?.title) title.textContent = BRAND.whoAreYou.title;
    if (waitingRoomHeading && BRAND.whoAreYou?.waitingRoomHeading)
        waitingRoomHeading.textContent = BRAND.whoAreYou.waitingRoomHeading;
    if (waitingRoomDescription && BRAND.whoAreYou?.waitingRoomDescription)
        waitingRoomDescription.innerHTML = BRAND.whoAreYou.waitingRoomDescription;
    if (waitingRoomStatus && BRAND.whoAreYou?.waitingRoomStatus)
        waitingRoomStatus.textContent = BRAND.whoAreYou.waitingRoomStatus;
    if (waitingRoomHostLink && BRAND.whoAreYou?.waitingRoomHostLink)
        waitingRoomHostLink.textContent = BRAND.whoAreYou.waitingRoomHostLink;
    if (waitingRoomLoginLink && BRAND.whoAreYou?.waitingRoomLoginLink)
        waitingRoomLoginLink.textContent = BRAND.whoAreYou.waitingRoomLoginLink;
}

function customizeLogin() {
    if (loginHeading && BRAND.login?.heading) loginHeading.textContent = BRAND.login.heading;
    if (loginDescription && BRAND.login?.description) loginDescription.textContent = BRAND.login.description;
    if (BRAND.login?.buttonLabel) {
        const loginBtnText = document.getElementById('loginBtnText');
        if (loginBtnText) {
            loginBtnText.innerHTML = '<i class="fa-solid fa-right-to-bracket"></i>&nbsp; ' + BRAND.login.buttonLabel;
        } else if (loginButton) {
            loginButton.textContent = BRAND.login.buttonLabel;
        }
    }
}

initialize();
