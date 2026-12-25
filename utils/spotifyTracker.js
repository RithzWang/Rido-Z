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

const TARGET_CHANNEL_ID = '1585994229459587285';
const POLL_INTERVAL_MS = 10_000; // Check every 10 seconds
const SPOTIFY_ACCOUNT_URL = 'https://open.spotify.com/user/31ljrymawsram5zmxn4sbutp7bxm';

let lastTrackId = null;
let lastTrackData = null;
let lastMessage = null;
let isCurrentlyPlaying = false;

function buildTrackMessage(track, isPlaying) {
    const statusText = isPlaying ? 'RITZ IS LISTENING TO' : 'RITZ WAS LISTENING TO';
    const songName = track.song || 'Unknown Track';
    const songLink = track.track_url || 'https://open.spotify.com';
    const artist = track.artist || 'Unknown Artist';
    const album = track.album || 'Unknown Album';
    const songImage = track.album_art || null;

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

function startSpotifyTracker(client) {
    setInterval(async () => {
        const data = await fetchSpotifyNowPlaying();

        // 1. User stopped/paused listening -> edit last message to "WAS"
        if (!data?.listening_to_spotify || !data.spotify) {
            if (isCurrentlyPlaying && lastMessage && lastTrackData) {
                await lastMessage.edit(buildTrackMessage(lastTrackData, false)).catch(err => {
                    console.error('[Spotify Tracker] Edit error (stopped):', err.message);
                });
                isCurrentlyPlaying = false;
            }
            return;
        }

        const track = data.spotify;
        const currentId = track.id || `${track.song}-${track.artist}`;

        // 2. Same song is still playing -> if it was previously paused, switch back to "IS"
        if (currentId === lastTrackId) {
            if (!isCurrentlyPlaying && lastMessage && lastTrackData) {
                await lastMessage.edit(buildTrackMessage(lastTrackData, true)).catch(err => {
                    console.error('[Spotify Tracker] Edit error (resumed):', err.message);
                });
                isCurrentlyPlaying = true;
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
            lastMessage = sentMessage;
            isCurrentlyPlaying = true;
        }
    }, POLL_INTERVAL_MS);

    console.log('[Spotify Tracker] Started polling Spotify');
}

module.exports = { startSpotifyTracker };