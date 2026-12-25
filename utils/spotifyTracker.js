const {
    TextDisplayBuilder,
    ThumbnailBuilder,
    SectionBuilder,
    SeparatorBuilder,
    SeparatorSpacingSize,
    ContainerBuilder,
    MessageFlags
} = require('discord.js');

const SPOTIFY_API_URL = 'https://rido-z.onrender.com/v1/spotify';
const TARGET_CHANNEL_ID = '1585994229459587285';
const POLL_INTERVAL_MS = 10_000; // Check every 10 seconds

let lastTrackId = null;

async function fetchCurrentTrack() {
    try {
        const res = await fetch(SPOTIFY_API_URL);
        if (!res.ok) return null;
        return await res.json();
    } catch (err) {
        console.error('[Spotify Tracker] Fetch error:', err.message);
        return null;
    }
}

function buildTrackMessage(track) {
    const songName = track.title || track.name || 'Unknown Track';
    const songLink = track.songUrl || track.url || 'https://open.spotify.com';
    const artist = track.artist || track.artists || 'Unknown Artist';
    const album = track.album || 'Unknown Album';
    const songImage = track.albumArt || track.albumImageUrl || track.cover || null;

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
        const data = await fetchCurrentTrack();
        if (!data || !data.isPlaying) return;

        const currentId = data.trackId || data.id || `${data.title}-${data.artist}`;
        if (currentId === lastTrackId) return;

        lastTrackId = currentId;

        const channel = await client.channels.fetch(TARGET_CHANNEL_ID).catch(() => null);
        if (!channel || !channel.isTextBased()) return;

        await channel.send(buildTrackMessage(data)).catch(err => {
            console.error('[Spotify Tracker] Send error:', err.message);
        });
    }, POLL_INTERVAL_MS);

    console.log('[Spotify Tracker] Started polling /v1/spotify');
}

module.exports = { startSpotifyTracker };