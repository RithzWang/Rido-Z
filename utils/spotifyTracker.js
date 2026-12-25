const {
    TextDisplayBuilder,
    ThumbnailBuilder,
    SectionBuilder,
    SeparatorBuilder,
    SeparatorSpacingSize,
    ContainerBuilder,
    MessageFlags
} = require('discord.js');

const { fetchSpotifyNowPlaying } = require('../fetchAccount');
const SpotifyTrackerState = require('../schema/SpotifyTrackerState');

const TARGET_CHANNEL_ID = '1585994229459587285';
const POLL_INTERVAL_MS = 10_000; // Check every 10 seconds
const SPOTIFY_ACCOUNT_URL = 'https://open.spotify.com/user/31ljrymawsram5zmxn4sbutp7bxm';

let lastTrackId = null;
let lastTrackData = null;
let lastMessageId = null;
let lastMessage = null;
let isCurrentlyPlaying = false;

async function loadState(client) {
    const state = await SpotifyTrackerState.findOne({ key: 'main' }).lean();
    if (!state) return;

    lastTrackId = state.lastTrackId || null;
    lastTrackData = state.lastTrackData || null;
    lastMessageId = state.lastMessageId || null;
    isCurrentlyPlaying = !!state.isCurrentlyPlaying;

    if (lastMessageId) {
        const channel = await client.channels.fetch(TARGET_CHANNEL_ID).catch(() => null);
        if (channel && channel.isTextBased()) {
            lastMessage = await channel.messages.fetch(lastMessageId).catch(() => null);
        }
    }
}

async function saveState() {
    await SpotifyTrackerState.findOneAndUpdate(
        { key: 'main' },
        {
            lastTrackId,
            lastMessageId,
            lastTrackData,
            isCurrentlyPlaying
        },
        { upsert: true, new: true }
    );
}

function buildTrackMessage(track, isPlaying) {
    const statusText = isPlaying ? 'RITZ IS LISTENING TO' : 'RITZ WAS LISTENING TO';
    const songName = track.song || 'Unknown Track';
    const songLink = track.track_url || 'https://open.spotify.com';
    const artist = track.artist || 'Unknown Artist';
    const album = track.album || 'Unknown Album';
    const songImage = track.album_art || null;
    const device = track.device || 'Unknown Device';
    const deviceType = track.device_type || 'Unknown';
    const volume =
        track.volume_percent !== null && track.volume_percent !== undefined
            ? `${track.volume_percent}%`
            : 'N/A';

    const section = new SectionBuilder()
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                `-# **${statusText}**\n## [${songName}](<${songLink}>)\n**Artist:** ${artist}\n**Album:** ${album}`
            )
        );

    if (songImage) {
        section.setThumbnailAccessory(
            new ThumbnailBuilder().setURL(songImage)
        );
    }

    const components = [
        new ContainerBuilder()
            .addSectionComponents(section)
            .addSeparatorComponents(
                new SeparatorBuilder()
                    .setSpacing(SeparatorSpacingSize.Small)
                    .setDivider(true)
            )
            .addTextDisplayComponents(
                new TextDisplayBuilder().setContent(
                    `-# Device: ${device} (${deviceType})\n-# Volume: ${volume}`
                )
            )
            .addSeparatorComponents(
                new SeparatorBuilder()
                    .setSpacing(SeparatorSpacingSize.Small)
                    .setDivider(true)
            )
            .addTextDisplayComponents(
                new TextDisplayBuilder().setContent(
                    `-# <:app_spotify:1585637531071029350> [Follow My Spotify](<${SPOTIFY_ACCOUNT_URL}>)`
                )
            )
    ];

    return {
        components,
        flags: [
            MessageFlags.IsComponentsV2,
            MessageFlags.SuppressNotifications
        ]
    };
}

async function startSpotifyTracker(client) {
    await loadState(client);

    setInterval(async () => {
        const data = await fetchSpotifyNowPlaying();

        // 1. User stopped/paused listening -> edit last message to "WAS"
        if (!data?.listening_to_spotify || !data.spotify) {
            if (isCurrentlyPlaying && lastMessage && lastTrackData) {
                await lastMessage.edit(buildTrackMessage(lastTrackData, false)).catch(err => {
                    console.error('[Spotify Tracker] Edit error (stopped):', err.message);
                });
                isCurrentlyPlaying = false;
                await saveState();
            }
            return;
        }

        const track = data.spotify;
        const currentId = track.id || `${track.song}-${track.artist}`;

        // 2. Same song is still playing -> don't resend; only switch "WAS" -> "IS" if it was paused
        if (currentId === lastTrackId) {
            if (!isCurrentlyPlaying && lastMessage && lastTrackData) {
                await lastMessage.edit(buildTrackMessage(lastTrackData, true)).catch(err => {
                    console.error('[Spotify Tracker] Edit error (resumed):', err.message);
                });
                isCurrentlyPlaying = true;
                await saveState();
            }
            return;
        }

        // 3. New song started -> edit previous message to "WAS"
        if (lastMessage && lastTrackData) {
            await lastMessage.edit(buildTrackMessage(lastTrackData, false)).catch(err => {
                console.error('[Spotify Tracker] Edit error (previous song):', err.message);
            });
        }

        const channel = await client.channels.fetch(TARGET_CHANNEL_ID).catch(() => null);
        if (!channel || !channel.isTextBased()) return;

        // Send new song as "IS"
        const sentMessage = await channel.send(buildTrackMessage(track, true)).catch(err => {
            console.error('[Spotify Tracker] Send error:', err.message);
            return null;
        });

        if (sentMessage) {
            lastTrackId = currentId;
            lastTrackData = track;
            lastMessageId = sentMessage.id;
            lastMessage = sentMessage;
            isCurrentlyPlaying = true;
            await saveState();
        }
    }, POLL_INTERVAL_MS);

    console.log('[Spotify Tracker] Started polling Spotify (with MongoDB state)');
}

module.exports = { startSpotifyTracker };