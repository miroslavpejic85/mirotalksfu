'use strict';

require('should');

const {
    buildIcs,
    buildInvitationText,
    formatMeetingTime,
    formatTimeZone,
    getDefaultStart,
    googleCalendarUrl,
    mailtoUrl,
    outlookCalendarUrl,
    parseDuration,
    parseEmails,
    utcToZonedParts,
    zonedTimeToUtc,
    escapeText,
    foldLine,
    toUtcStamp,
    toFileName,
} = require('../public/js/CalendarInvite');

const utf8Bytes = (text) => Buffer.byteLength(text, 'utf8');

function unfold(ics) {
    return ics.replace(/\r\n /g, '');
}

// Intl uses thin / narrow no-break spaces around the range dash and before AM/PM.
const plain = (text) => text.replace(/[\u2009\u202f\u00a0]/g, ' ');

describe('test-CalendarInvite', () => {
    describe('parseDuration', () => {
        it('accepts whole minutes between 1 and 1440', () => {
            parseDuration('60').should.equal(60);
            parseDuration(1).should.equal(1);
            parseDuration(' 1440 ').should.equal(1440);
        });

        it('rejects invalid durations', () => {
            [0, '0', '1441', '-5', '1.5', 'abc', '', null, undefined].forEach((value) => {
                (parseDuration(value) === null).should.be.true(`expected ${value} to be rejected`);
            });
        });
    });

    describe('getDefaultStart', () => {
        const at = (time) => new Date(`2026-11-18T${time}:00`);
        const hhmm = (date) => date.toTimeString().slice(0, 5);

        it('rounds up to the next half hour at least 15 minutes ahead', () => {
            hhmm(getDefaultStart(at('09:00'))).should.equal('09:30');
            hhmm(getDefaultStart(at('09:10'))).should.equal('09:30');
            hhmm(getDefaultStart(at('09:16'))).should.equal('10:00');
            hhmm(getDefaultStart(at('09:45'))).should.equal('10:00');
        });

        it('rolls over to the next day', () => {
            const start = getDefaultStart(at('23:50'));
            start.getDate().should.equal(19);
            hhmm(start).should.equal('00:30');
        });
    });

    describe('escapeText', () => {
        it('escapes iCalendar TEXT special characters', () => {
            escapeText('a\\b;c,d\ne\r\nf').should.equal('a\\\\b\\;c\\,d\\ne\\nf');
        });
    });

    describe('foldLine', () => {
        it('keeps short lines unchanged', () => {
            foldLine('SUMMARY:Hello').should.equal('SUMMARY:Hello');
        });

        it('folds at 75 octets without splitting multi-byte characters', () => {
            const line = 'DESCRIPTION:' + 'Ünïcødé 会议 😀 '.repeat(20);
            const folded = foldLine(line);
            folded.split('\r\n').forEach((part) => (utf8Bytes(part) <= 75).should.be.true());
            folded.replace(/\r\n /g, '').should.equal(line);
        });
    });

    describe('buildIcs', () => {
        const start = new Date(Date.UTC(2026, 10, 18, 8, 30));
        const now = new Date(Date.UTC(2026, 10, 17, 12, 0, 5));
        const url = 'https://sfu.mirotalk.com/join/my-room?name=a,b';

        const ics = buildIcs({
            title: 'MiroTalk SFU meeting: my-room',
            description: 'Click to join: ' + url + '\nPassword: p;w,d',
            url,
            start,
            durationMinutes: 90,
            uid: 'abc-123@sfu.mirotalk.com',
            now,
        });

        it('produces a valid VCALENDAR with CRLF line endings', () => {
            ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n').should.be.true();
            ics.endsWith('END:VALARM\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n').should.be.true();
            ics.replace(/\r\n/g, '').includes('\n').should.be.false();
            ics.split('\r\n').forEach((line) => (utf8Bytes(line) <= 75).should.be.true());
        });

        it('uses UTC start, end and stamp times', () => {
            const text = unfold(ics);
            text.should.containEql('DTSTART:20261118T083000Z\r\n');
            text.should.containEql('DTEND:20261118T100000Z\r\n');
            text.should.containEql('DTSTAMP:20261117T120005Z\r\n');
            text.should.containEql('UID:abc-123@sfu.mirotalk.com\r\n');
        });

        it('adds a reminder 10 minutes before the meeting', () => {
            unfold(ics).should.containEql(
                'BEGIN:VALARM\r\nACTION:DISPLAY\r\nDESCRIPTION:MiroTalk SFU meeting: my-room\r\nTRIGGER:-PT10M\r\nEND:VALARM\r\n'
            );
        });

        it('escapes text values but keeps the URL property raw', () => {
            const text = unfold(ics);
            text.should.containEql('SUMMARY:MiroTalk SFU meeting: my-room\r\n');
            text.should.containEql(
                'DESCRIPTION:Click to join: https://sfu.mirotalk.com/join/my-room?name=a\\,b\\nPassword: p\\;w\\,d\r\n'
            );
            text.should.containEql(`URL:${url}\r\n`);
            text.should.containEql('LOCATION:https://sfu.mirotalk.com/join/my-room?name=a\\,b\r\n');
        });

        it('rejects invalid start dates and durations', () => {
            (() => buildIcs({ title: 't', start: new Date('x'), durationMinutes: 60 })).should.throw(
                'Invalid start date'
            );
            (() => buildIcs({ title: 't', start, durationMinutes: 0 })).should.throw('Invalid duration');
        });
    });

    describe('time zones', () => {
        it('converts a wall-clock time in a time zone to UTC and back', () => {
            const start = zonedTimeToUtc('2026-12-21', '04:00', 'Europe/Rome');
            start.toISOString().should.equal('2026-12-21T03:00:00.000Z');
            utcToZonedParts(start, 'Europe/Rome').should.eql({ date: '2026-12-21', time: '04:00' });
            utcToZonedParts(start, 'America/New_York').should.eql({ date: '2026-12-20', time: '22:00' });
            zonedTimeToUtc('2026-07-01', '09:30', 'Asia/Kolkata')
                .toISOString()
                .should.equal('2026-07-01T04:00:00.000Z');
        });

        it('uses the offset in effect on the meeting date (DST)', () => {
            zonedTimeToUtc('2026-07-01', '12:00', 'Europe/Rome').toISOString().should.equal('2026-07-01T10:00:00.000Z');
            formatTimeZone('Europe/Rome', Date.UTC(2026, 6, 1)).should.equal('Europe/Rome (GMT+02:00)');
            formatTimeZone('America/Los_Angeles', Date.UTC(2026, 11, 1)).should.equal(
                'America/Los Angeles (GMT-08:00)'
            );
            formatTimeZone('UTC', Date.UTC(2026, 11, 1)).should.equal('UTC (GMT+00:00)');
        });

        it('moves a time skipped by daylight saving forward', () => {
            // Clocks in Rome jump from 02:00 to 03:00 on 29 March 2026.
            zonedTimeToUtc('2026-03-29', '02:30', 'Europe/Rome').toISOString().should.equal('2026-03-29T01:30:00.000Z');
        });

        it('rejects incomplete or impossible dates and unknown time zones', () => {
            (zonedTimeToUtc('', '10:00', 'UTC') === null).should.be.true();
            (zonedTimeToUtc('2026-02-30', '10:00', 'UTC') === null).should.be.true();
            (zonedTimeToUtc('2026-11-18', '25:00', 'UTC') === null).should.be.true();
            (zonedTimeToUtc('2026-11-18', '10:00', 'Mars/Base') === null).should.be.true();
        });
    });

    describe('meeting text and links', () => {
        const start = new Date(Date.UTC(2026, 11, 21, 3, 0));
        const meeting = {
            title: 'Meeting: bright-river',
            start,
            end: new Date(start.getTime() + 60 * 60 * 1000),
            timeZone: 'Europe/Rome',
            url: 'https://sfu.mirotalk.com/join/bright-river',
            hour12: true,
        };

        it('formats the meeting time range in its time zone', () => {
            plain(formatMeetingTime(meeting)).should.equal('Monday, December 21, 2026, 4:00 – 5:00 AM');
            plain(formatMeetingTime({ ...meeting, timeZone: 'America/New_York', hour12: false })).should.match(
                /^Sunday, December 20, 2026,? 22:00 – 23:00$/
            );
            (() => formatMeetingTime({ ...meeting, end: start })).should.throw('Invalid meeting time');
        });

        it('builds the invitation text with the password only when set', () => {
            const text = plain(buildInvitationText({ ...meeting, productName: 'MiroTalk SFU' }));
            text.should.equal(
                [
                    "You're invited to a MiroTalk SFU meeting.",
                    '',
                    'Meeting: bright-river',
                    'Monday, December 21, 2026, 4:00 – 5:00 AM',
                    'Time zone: Europe/Rome (GMT+01:00)',
                    '',
                    'Join the meeting:',
                    'https://sfu.mirotalk.com/join/bright-river',
                ].join('\n')
            );
            buildInvitationText({ ...meeting, password: 'p4ss' }).should.endWith('\n\nPassword: p4ss');
        });

        it('builds Google and Outlook calendar links in UTC with %20 spaces', () => {
            const google = new URL(googleCalendarUrl({ ...meeting, description: 'Join now' }));
            google.origin.should.equal('https://calendar.google.com');
            google.searchParams.get('dates').should.equal('20261221T030000Z/20261221T040000Z');
            google.searchParams.get('ctz').should.equal('Europe/Rome');
            google.searchParams.get('text').should.equal('Meeting: bright-river');
            google.searchParams.get('details').should.equal('Join now');
            google.search.includes('+').should.be.false();

            const outlook = new URL(outlookCalendarUrl(meeting));
            outlook.searchParams.get('startdt').should.equal('2026-12-21T03:00:00Z');
            outlook.searchParams.get('enddt').should.equal('2026-12-21T04:00:00Z');
            outlook.searchParams.get('subject').should.equal('Meeting: bright-river');
            outlook.searchParams.get('location').should.equal(meeting.url);
        });
    });

    describe('emails', () => {
        it('splits, unwraps and dedupes addresses and reports invalid ones', () => {
            parseEmails('Ann Lee <ann@example.com>; bob@example.com,\nANN@example.com  nope mailto:c@d.io').should.eql({
                valid: ['ann@example.com', 'bob@example.com', 'c@d.io'],
                invalid: ['nope'],
            });
            parseEmails('').should.eql({ valid: [], invalid: [] });
        });

        it('builds a mailto link with recipients, subject and body', () => {
            mailtoUrl({ to: ['a+b@x.com', 'c@y.org'], subject: 'Hi there', body: 'Line 1\nLine 2' }).should.equal(
                'mailto:a%2Bb@x.com,c@y.org?subject=Hi%20there&body=Line%201%0ALine%202'
            );
        });
    });

    describe('toFileName', () => {
        it('creates a safe .ics file name', () => {
            toFileName('my-room').should.equal('my-room.ics');
            toFileName('Meeting: my-room').should.equal('Meeting_my-room.ics');
            toFileName('../a b/c?').should.equal('a_b_c.ics');
            toFileName('').should.equal('meeting.ics');
        });
    });

    it('formats UTC stamps without separators or milliseconds', () => {
        toUtcStamp(new Date(Date.UTC(2026, 0, 2, 3, 4, 5, 678))).should.equal('20260102T030405Z');
    });
});
