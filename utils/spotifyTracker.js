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

let lastTrackId = null;

function buildTrackMessage(track) {
    const songName = track.song || 'Unknown Track';
    const songLink = track.track_url || 'https://open.spotify.com';
    const artist = track.artist || 'Unknown Artist';
    const album = track.album || 'Unknown Album';
    const songImage = track.album_art || null;

    const section = new SectionBuilder()
        .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(
                `-# **RITZ IS LISTENING TO**\n## [${songName}](<${songLink}>)\n**Artist:** ${artist}\n**Album:** ${album}`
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
        if (!data?.listening_to_spotify || !data.spotify) return;

        const currentId = data.spotify.id || `${data.spotify.song}-${data.spotify.artist}`;
        if (currentId === lastTrackId) return;

        lastTrackId = currentId;

        const channel = await client.channels.fetch(TARGET_CHANNEL_ID).catch(() => null);
        if (!channel || !channel.isTextBased()) return;

        await channel.send(buildTrackMessage(data.spotify)).catch(err => {
            console.error('[Spotify Tracker] Send error:', err.message);
        });
    }, POLL_INTERVAL_MS);

    console.log('[Spotify Tracker] Started polling Spotify');
}

module.exports = { startSpotifyTracker };