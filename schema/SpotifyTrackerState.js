const mongoose = require('mongoose');

const spotifyTrackerStateSchema = new mongoose.Schema({
    key: { type: String, required: true, unique: true, default: 'main' },
    lastTrackId: { type: String, default: null },
    lastMessageId: { type: String, default: null },
    lastTrackData: { type: mongoose.Schema.Types.Mixed, default: null },
    previousTrackData: { type: mongoose.Schema.Types.Mixed, default: null },
    isCurrentlyPlaying: { type: Boolean, default: false }
});

module.exports = mongoose.model('SpotifyTrackerState', spotifyTrackerStateSchema);