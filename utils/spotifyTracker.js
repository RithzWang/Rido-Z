const { MessageFlags } = require('discord.js');

const { fetchSpotifyNowPlaying } = require('../fetchAccount');
const SpotifyTrackerState = require('../schema/SpotifyTrackerState');

const TARGET_CHANNEL_ID = '1585994229459587285';
const TARGET_MESSAGE_ID = '1586003841239879733';
const POLL_INTERVAL_MS = 10_000; // Check every 10 seconds
const SPOTIFY_ACCOUNT_URL = 'https://open.spotify.com/user/31ljrymawsram5zmxn4sbutp7bxm';

// ThumbnailSize enum:
// 0 = LARGE_RESPONSIVE, 1 = LARGE, 2 = MEDIUM_RESPONSIVE, 3 = MEDIUM, 4 = SMALL
const THUMBNAIL_SIZE = 2;
// Switch to 12 if your API version expects type 12 inside Section V2
const THUMBNAIL_TYPE = 11;

let lastTrackData = null;
let previousTrackData = null;
let isCurrentlyPlaying = false;
let lastStateSignature = null;
let targetMessage = null;

function getStateSignature(track, prevTrack, isPlaying) {
    if (!track) return `playing:${isPlaying}`;
    return [
        isPlaying,
        track.id || track.song,
        prevTrack?.id || prevTrack?.song || '',
        track.device || '',
        track.device_type || '',
        track.volume_percent ?? '',
        track.repeat_state || 'off'
    ].join('|');
}

async function loadState(client) {
    const state = await SpotifyTrackerState.findOne({ key: 'main' }).lean();
    if (state) {
        lastTrackData = state.lastTrackData || null;
        previousTrackData = state.previousTrackData || null;
        isCurrentlyPlaying = !!state.isCurrentlyPlaying;
        lastStateSignature = getStateSignature(lastTrackData, previousTrackData, isCurrentlyPlaying);
    }

    const channel = await client.channels.fetch(TARGET_CHANNEL_ID).catch(() => null);
    if (channel && channel.isTextBased()) {
        targetMessage = await channel.messages.fetch(TARGET_MESSAGE_ID).catch(() => null);
    }
}

async function saveState() {
    await SpotifyTrackerState.findOneAndUpdate(
        { key: 'main' },
        {
            lastTrackId: lastTrackData?.id || null,
            lastMessageId: TARGET_MESSAGE_ID,
            lastTrackData,
            previousTrackData,
            isCurrentlyPlaying
        },
        { upsert: true, new: true }
    );
}

function buildSectionV2(track, showRepeatTrackIcon = false) {
    const songName = track.song || 'Unknown Track';
    const songLink = track.track_url || 'https://open.spotify.com';
    const artist = track.artist || 'Unknown Artist';
    const album = track.album || 'Unknown Album';
    const songImage = track.album_art || null;
    const repeatPrefix = showRepeatTrackIcon && track.repeat_state === 'track'
        ? '<:repeat_1_on:1586035504493760665> '
        : '';

    const section = {
        type: 29, // Section V2
        components: [
            {
                type: 10, // TextDisplay
                content: `## ${repeatPrefix}[${songName}](<${songLink}>)\n**Artist:** ${artist}\n**Album:** ${album}`
            }
        ]
    };

    if (songImage) {
        section.leading_accessory = {
            type: THUMBNAIL_TYPE,
            media: { url: songImage },
            size: THUMBNAIL_SIZE,
            description: `${songName} cover art`,
            spoiler: false
        };
    }

    return section;
}

function buildSeparator() {
    return {
        type: 14, // Separator
        divider: true,
        spacing: 1 // Small
    };
}

function buildTrackMessage(track, prevTrack, isPlaying) {
    const statusText = isPlaying ? 'LISTENING TO' : 'LISTENED TO';
    const device = track.device || 'Unknown Device';
    const deviceType = track.device_type || 'Unknown';
    const volume =
        track.volume_percent !== null && track.volume_percent !== undefined
            ? `${track.volume_percent}%`
            : 'N/A';

    const containerComponents = [];

    if (prevTrack) {
        containerComponents.push(
            {
                type: 10,
                content: '-# **PREVIOUS SONG**'
            },
            buildSectionV2(prevTrack, false),
            buildSeparator()
        );
    }

    containerComponents.push(
        {
            type: 10,
            content: `-# **${statusText}**`
        },
        buildSectionV2(track, true),
        buildSeparator(),
        {
            type: 10,
            content: `-# Device: ${device} (${deviceType})\n-# Volume: ${volume}`
        },
        buildSeparator(),
        {
            type: 1, // ActionRow
            components: [
                {
                    type: 2, // Button
                    style: 5, // Link
                    label: 'Follow My Spotify',
                    emoji: '510214342034325504',
                    url: SPOTIFY_ACCOUNT_URL
                }
            ]
        }
    );

    return {
        components: [
            {
                type: 17, // Container
                components: containerComponents
            }
        ],
        flags: [
            MessageFlags.IsComponentsV2,
            MessageFlags.SuppressNotifications
        ]
    };
}

async function getTargetMessage(client) {
    if (targetMessage) return targetMessage;
    const channel = await client.channels.fetch(TARGET_CHANNEL_ID).catch(() => null);
    if (!channel || !channel.isTextBased()) return null;
    targetMessage = await channel.messages.fetch(TARGET_MESSAGE_ID).catch(() => null);
    return targetMessage;
}

async function startSpotifyTracker(client) {
    await loadState(client);

    setInterval(async () => {
        const msg = await getTargetMessage(client);
        if (!msg) return;

        const data = await fetchSpotifyNowPlaying();

        // 1. User stopped/paused listening -> edit message to "LISTENED TO"
        if (!data?.listening_to_spotify || !data.spotify) {
            if (isCurrentlyPlaying && lastTrackData) {
                await msg.edit(buildTrackMessage(lastTrackData, previousTrackData, false)).catch(err => {
                    console.error('[Spotify Tracker] Edit error (stopped):', err.message);
                });
                isCurrentlyPlaying = false;
                lastStateSignature = getStateSignature(lastTrackData, previousTrackData, false);
                await saveState();
            }
            return;
        }

        const track = data.spotify;
        const currentTrackId = track.id || `${track.song}-${track.artist}`;
        const lastId = lastTrackData ? (lastTrackData.id || `${lastTrackData.song}-${lastTrackData.artist}`) : null;

        // If the song changed, shift the old current song into previousTrackData
        const nextPreviousTrack =
            lastTrackData && currentTrackId !== lastId
                ? lastTrackData
                : previousTrackData;

        // 2. Edit only if song, previous song, playing state, device, volume, or repeat state changed
        const currentSignature = getStateSignature(track, nextPreviousTrack, true);
        if (currentSignature === lastStateSignature) return;

        await msg.edit(buildTrackMessage(track, nextPreviousTrack, true)).catch(err => {
            console.error('[Spotify Tracker] Edit error (update):', err.message);
        });

        previousTrackData = nextPreviousTrack;
        lastTrackData = track;
        isCurrentlyPlaying = true;
        lastStateSignature = currentSignature;
        await saveState();
    }, POLL_INTERVAL_MS);

    console.log(`[Spotify Tracker] Started updating message ${TARGET_MESSAGE_ID}`);
}

module.exports = { startSpotifyTracker };