'use strict';

class LocalStorage {
    constructor() {
        this.MEDIA_TYPE = {
            audio: 'audio',
            video: 'video',
            speaker: 'speaker',
        };

        this.INIT_CONFIG = {
            audio: true,
            video: true,
        };

        this.SFU_SETTINGS = {
            share_on_join: true, // popup message on join
            show_chat_on_msg: true, // show chat on new message
            chat_on_video: '', // show new messages over the video instead of opening the chat: '' (off) | top | bottom
            transcript_show_on_msg: true, // show transcript on new message
            transcript_send_to_all: true, // send transcript to all participants
            speech_in_msg: false, // speech incoming message
            chat_time_12h: null, // null = server default (CHAT_TIME_FORMAT), true = 12-hour AM/PM, false = 24-hour
            moderator_video_start_privacy: false, // Everyone starts video in privacy mode
            moderator_audio_start_muted: false, // Everyone starts muted in the room
            moderator_video_start_hidden: false, // Everyone starts hidden in the room
            moderator_noise_suppression_start_off: false, // Everyone starts with noise suppression off
            moderator_audio_cant_unmute: false, // Everyone can't unmute themselves
            moderator_video_cant_unhide: false, // Everyone can't unhide themselves
            moderator_screen_cant_share: false, // Everyone can't share screen
            moderator_screen_annotations_cant_draw: false, // Only presenter can draw screen annotations
            moderator_chat_cant_privately: false, // Everyone can't chat privately, only Public chat allowed
            moderator_chat_cant_publicly: false, // Everyone can't chat publicly, only Private chat allowed
            moderator_chat_cant_save: false, // Only presenter can save the chat messages
            moderator_chatgpt_access: 'everyone', // Who can use ChatGPT: everyone | presenters | selected | nobody
            moderator_deep_seek_access: 'everyone', // Who can use DeepSeek: everyone | presenters | selected | nobody
            moderator_files_cant_share: false, // Only presenter can share files
            moderator_editor_cant_save: false, // Only presenter can save or copy the shared editor
            moderator_whiteboard_cant_save: false, // Only presenter can save the whiteboard
            moderator_media_cant_sharing: false, // Everyone can't share media
            moderator_media_cant_control: false, // Only presenters and the sharer can play/pause/seek/close shared media
            moderator_polls_cant_create: false, // Only presenter can create/edit/delete polls
            moderator_chat_cant_use: false, // Only presenters can use the chat, hidden to the guests
            moderator_polls_cant_use: false, // Only presenters can use polls and quizzes, hidden to the guests
            moderator_whiteboard_cant_use: false, // Only presenters can open and draw on the whiteboard, guests watch
            moderator_editor_cant_use: false, // Only presenters can open and write in the editor, guests read
            moderator_snapshot_cant_take: false, // Only presenters can take snapshots
            moderator_reactions_cant_send: false, // Only presenters can send emoji and GIF reactions
            moderator_hand_cant_raise: false, // Only presenters can raise the hand
            moderator_transcription_cant_use: false, // Only presenters can transcribe and read the transcripts
            moderator_disconnect_all_on_leave: false, // Disconnect all participants on leave room
            dominant_speaker_focus: false, // Focus on dominant speaker
            mic_noise_suppression: true, // Noise suppression using RNNoise
            mic_noise_suppression_user_set: false, // user explicitly toggled it, so the server default no longer applies
            speaker_volume: 100, // master output volume 0-100
            video_fps: 0, // default 1280x768 30fps
            aspect_ratio: 0, // default (adaptive)
            screen_optimization: 1, // default detail (1): For high fidelity (screen sharing with text/graphics) || motion (2): For high frame rate (video playback, game streaming)
            screen_fps: 3, // default 1920x1080 15fps
            broadcasting: false, // default false (one to many a/v streaming)
            lobby: false, // default false
            pitch_bar: true, // volume indicator: shows the speaker whether they are loud enough
            speaking_highlight: true, // border around the active speaker's tile
            sounds: true, // room notify sounds
            sound_events: {}, // events explicitly turned on or off by the user, the others follow the defaults
            show_camera_off_participants: true, // show participants with the camera off in the grid
            keep_buttons_visible: true, // Keep buttons always visible
            keep_video_buttons_visible: false, // Keep the video header buttons always visible (default: only on tile hover)
            chat_pin: true, // Auto pin chat on open
            keyboard_shortcuts: false, // keyboard shortcuts
            host_only_recording: false, // presenter
            rec_server: false, // The recording will be stored on the server rather than locally
            video_obj_fit: 2, // cover
            video_controls: 0, // off
            theme: 0, // dark
            theme_color: '#000000', // custom theme color
            theme_custom: false, // keep custom theme
            buttons_bar: 0, // horizontal (bottom row)
            pin_grid: 0, // speaker left
            participant_view: 'grid',
            screen_cam_layout: 'separate', // camera while screen sharing: separate | pip | split
            peer_avatar: '', // persisted avatar URL
            gesture_hand_raise: false, // raise hand by holding up open palm for 2s
        };

        this.DEVICES_COUNT = {
            audio: 0,
            speaker: 0,
            video: 0,
        };

        this.LOCAL_STORAGE_DEVICES = {
            audio: {
                count: 0,
                index: 0,
                select: null,
            },
            speaker: {
                count: 0,
                index: 0,
                select: null,
            },
            video: {
                count: 0,
                index: 0,
                select: null,
            },
        };
    }

    // ####################################################
    // SET LOCAL STORAGE
    // ####################################################

    setItemLocalStorage(key, value) {
        localStorage.setItem(key, value);
    }

    setObjectLocalStorage(name, object) {
        localStorage.setItem(name, JSON.stringify(object));
    }

    setSettings(settings) {
        this.SFU_SETTINGS = settings;
        this.setObjectLocalStorage('SFU_SETTINGS', this.SFU_SETTINGS);
    }

    setInitConfig(type, status) {
        switch (type) {
            case this.MEDIA_TYPE.audio:
                this.INIT_CONFIG.audio = status;
                break;
            case this.MEDIA_TYPE.video:
                this.INIT_CONFIG.video = status;
                break;
            default:
                break;
        }
        this.setObjectLocalStorage('INIT_CONFIG', this.INIT_CONFIG);
    }

    setLocalStorageDevices(type, index, select) {
        switch (type) {
            case this.MEDIA_TYPE.audio:
                this.LOCAL_STORAGE_DEVICES.audio.count = this.DEVICES_COUNT.audio;
                this.LOCAL_STORAGE_DEVICES.audio.index = index;
                this.LOCAL_STORAGE_DEVICES.audio.select = select;
                break;
            case this.MEDIA_TYPE.video:
                this.LOCAL_STORAGE_DEVICES.video.count = this.DEVICES_COUNT.video;
                this.LOCAL_STORAGE_DEVICES.video.index = index;
                this.LOCAL_STORAGE_DEVICES.video.select = select;
                break;
            case this.MEDIA_TYPE.speaker:
                this.LOCAL_STORAGE_DEVICES.speaker.count = this.DEVICES_COUNT.speaker;
                this.LOCAL_STORAGE_DEVICES.speaker.index = index;
                this.LOCAL_STORAGE_DEVICES.speaker.select = select;
                break;
            default:
                break;
        }
        this.setObjectLocalStorage('LOCAL_STORAGE_DEVICES', this.LOCAL_STORAGE_DEVICES);
    }

    // ####################################################
    // GET LOCAL STORAGE
    // ####################################################

    getLocalStorageSettings() {
        return this.getObjectLocalStorage('SFU_SETTINGS');
    }

    getLocalStorageInitConfig() {
        return this.getObjectLocalStorage('INIT_CONFIG');
    }

    getLocalStorageDevices() {
        return this.getObjectLocalStorage('LOCAL_STORAGE_DEVICES');
    }

    getItemLocalStorage(key) {
        return localStorage.getItem(key);
    }

    getObjectLocalStorage(name) {
        return JSON.parse(localStorage.getItem(name));
    }
}
