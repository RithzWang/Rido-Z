const {
    TextDisplayBuilder,
    ThumbnailBuilder,
    SectionBuilder,
    SeparatorBuilder,
    SeparatorSpacingSize,
    ButtonBuilder,
    ButtonStyle,
    ActionRowBuilder,
    ContainerBuilder,
    MessageFlags
} = require('discord.js');

const { fetchSpotifyNowPlaying } = require('../fetchAccount');
const SpotifyTrackerState = require('../schema/SpotifyTrackerState');

const TARGET_CHANNEL_ID = '1585994229459587285';
const TARGET_MESSAGE_ID = '1586003841239879733';
const POLL_INTERVAL_MS = 10_000; // Check every 10 seconds
const SPOTIFY_ACCOUNT_URL = 'https://open.spotify.com/user/31ljrymawsram5zmxn4sbutp7bxm';

let lastTrackData = null;
let isCurrentlyPlaying = false;
let lastStateSignature = null;
let targetMessage = null;

function getStateSignature(track, isPlaying) {
    if (!track) return `playing:${isPlaying}`;
    return [
        isPlaying,
        track.id || track.song,
        track.device || '',
        track.device_type || '',
        track.volume_percent ?? '',
        Boolean(track.shuffle_state),
        track.repeat_state || 'off'
    ].join('|');
}

async function loadState(client) {
    const state = await SpotifyTrackerState.findOne({ key: 'main' }).lean();
    if (state) {
        lastTrackData = state.lastTrackData || null;
        isCurrentlyPlaying = !!state.isCurrentlyPlaying;
        lastStateSignature = getStateSignature(lastTrackData, isCurrentlyPlaying);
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

    const shuffleEmoji = track.shuffle_state
        ? '<:shuffle_on:1586033051484422224>'
        : '<:shuffle_off:1586032885842841610>';

    const repeatState = track.repeat_state || 'off';
    const repeatEmoji =
        repeatState === 'track'
            ? '<:repeat_1_on:1586035504493760665>'
            : repeatState === 'context'
                ? '<:repeat_on:1586033094035767396>'
                : '<:repeat_off:1586032942981849281>';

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
                    // >>> -# ${shuffleEmoji} ${repeatEmoji}\n
                )
            )
            .addSeparatorComponents(
                new SeparatorBuilder()
                    .setSpacing(SeparatorSpacingSize.Small)
                    .setDivider(true)
            )
            .addActionRowComponents(
                new ActionRowBuilder().addComponents(
                    new ButtonBuilder()
                        .setStyle(ButtonStyle.Link)
                        .setLabel('Follow My Spotify ')
                        .setEmoji('1585637531071029350')
                        .setURL(SPOTIFY_ACCOUNT_URL)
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

        // 1. User stopped/paused listening -> edit message to "WAS"
        if (!data?.listening_to_spotify || !data.spotify) {
            if (isCurrentlyPlaying && lastTrackData) {
                await msg.edit(buildTrackMessage(lastTrackData, false)).catch(err => {
                    console.error('[Spotify Tracker] Edit error (stopped):', err.message);
                });
                isCurrentlyPlaying = false;
                lastStateSignature = getStateSignature(lastTrackData, false);
                await saveState();
            }
            return;
        }

        // 2. User is playing -> edit only if song, playing state, device, volume, shuffle, or repeat changed
        const track = data.spotify;
        const currentSignature = getStateSignature(track, true);
        if (currentSignature === lastStateSignature) return;

        await msg.edit(buildTrackMessage(track, true)).catch(err => {
            console.error('[Spotify Tracker] Edit error (update):', err.message);
        });

        lastTrackData = track;
        isCurrentlyPlaying = true;
        lastStateSignature = currentSignature;
        await saveState();
    }, POLL_INTERVAL_MS);

    console.log(`[Spotify Tracker] Started updating message ${TARGET_MESSAGE_ID}`);
}

module.exports = { startSpotifyTracker };