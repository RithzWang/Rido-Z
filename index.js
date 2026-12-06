const fs = require('fs');
const path = require('path');
const { 
    Client, 
    GatewayIntentBits, 
    Partials, 
    Collection,
    REST,
    Routes,
    ActivityType,
    DefaultWebSocketManagerOptions
} = require('discord.js');

// Override the browser property to trigger the mobile icon
DefaultWebSocketManagerOptions.identifyProperties.browser = 'Discord VR';

const mongoose = require('mongoose');
const moment = require('moment-timezone');

const youtubeTracker = require('./feature/youtube-track.js');
// const { initFetchAccount } = require('./fetchAccount'); 

// 👇 Import your new unified Database Translator, Chatbot, and Status Manager
const databaseTranslator = require('./feature/database-translator.js');
const personaChatbot = require('./feature/chatbot.js'); 


import express from 'express';
import linkedRoleRoutes from './linked-role.js'; // adjust path if inside a subfolder

const app = express();

app.get('/', (req, res) => {
  res.send("I'm alive");
});

// Mounts both /linked-role and /discord-oauth-callback
app.use('/', linkedRoleRoutes);

app.listen(process.env.PORT || 3000);


// Keep your hosting ping script if you use services like Replit/UptimeRobot
require('./keep_alive.js');

// --- CONFIGURATION ---
const config = require("./config.json");

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildVoiceStates,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent, 
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildMessageReactions,
        GatewayIntentBits.GuildPresences,
    ],
    partials: [ 
        Partials.Channel, 
        Partials.Message, 
        Partials.Reaction, 
        Partials.GuildMember, 
        Partials.User 
    ],
    // 👇 This forces the bot to show the mobile icon status
    
});

// --- COLLECTIONS ---
client.messageCommands = new Collection();
client.slashCommands = new Collection(); 

// --- 1. LOAD SLASH COMMAND HANDLER ---
require('./handlers/commandHandler.js')(client);

// --- 2. LOAD LEGACY MESSAGE COMMANDS ---
const normalCommandsPath = path.join(__dirname, 'commands/normal commands');
if (fs.existsSync(normalCommandsPath)) {
    const commandFiles = fs.readdirSync(normalCommandsPath).filter(file => file.endsWith('.js'));
    for (const file of commandFiles) {
        const filePath = path.join(normalCommandsPath, file);
        const command = require(filePath);
        if ('name' in command && 'execute' in command) {
            client.messageCommands.set(command.name, command);
            console.log(`✅ Loaded Message Command: ${command.name}`);
        }
    }
}

// --- 3. LOAD EVENTS ---
const eventsPath = path.join(__dirname, 'events');
if (fs.existsSync(eventsPath)) {
    const eventFiles = fs.readdirSync(eventsPath).filter(file => file.endsWith('.js'));
    for (const file of eventFiles) {
        const filePath = path.join(eventsPath, file);
        const event = require(filePath);
        
        // Skip 'ready' event if it's in the events folder, since we handle it below!
        if (event.name === 'ready' || event.name === 'clientReady') continue;

        if (event.once) {
            client.once(event.name, (...args) => event.execute(...args, client));
        } else {
            client.on(event.name, (...args) => event.execute(...args, client));
        }
    }
}

// --- 4. READY EVENT (AUTO DEPLOY & CLOCK) ---
client.once('clientReady', async () => {
    console.log(`✅ Logged in successfully as ${client.user.tag}`);

    // ==========================================
    // AUTO-DEPLOY SLASH COMMANDS
    // ==========================================
    const rest = new REST({ version: '10' }).setToken(process.env.TOKEN);
    
    const guildCommandsData = [];
    const globalCommandsData = [];
    
    client.slashCommands.forEach(command => {
        if (command.data) {
            if (command.guildOnly) {
                guildCommandsData.push(command.data.toJSON());
            } else {
                globalCommandsData.push(command.data.toJSON());
            }
        }
    });

    try {
        if (globalCommandsData.length > 0) {
            console.log(`🔄 Refreshing ${globalCommandsData.length} Global (/) commands...`);
            await rest.put(
                Routes.applicationCommands(client.user.id),
                { body: globalCommandsData }
            );
            console.log(`✅ Global commands registered.`);
        }

        if (config.guildId) {
            if (guildCommandsData.length > 0) {
                console.log(`🔄 Refreshing ${guildCommandsData.length} Guild-only (/) commands...`);
                await rest.put(
                    Routes.applicationGuildCommands(client.user.id, config.guildId),
                    { body: guildCommandsData }
                );
                console.log(`✅ Guild-only commands registered to server: ${config.guildId}`);
            } else {
                await rest.put(
                    Routes.applicationGuildCommands(client.user.id, config.guildId),
                    { body: [] }
                );
            }
        }
        
    } catch (error) {
        console.error("❌ Command Register Error:", error);
    }

    // ==========================================
    // DYNAMIC STATUS CLOCK
    // ==========================================
    setInterval(() => {
        // Ensure statusManager is defined elsewhere in your project if you use it here
        if (typeof statusManager !== 'undefined' && statusManager.getState().mode !== 'default') return;

        const now = moment().tz('Asia/Bangkok');
        const formattedTime = now.format('HH:mm');
        const currentHour = now.hour();

        let timeEmoji = '🌙'; 
        if (currentHour >= 6 && currentHour < 9) timeEmoji = '🌄'; 
        else if (currentHour >= 9 && currentHour < 16) timeEmoji = '☀️'; 
        else if (currentHour >= 16 && currentHour < 18) timeEmoji = '🌇'; 

        client.user.setPresence({
            activities: [{ 
                name: 'customstatus', 
                type: ActivityType.Custom, 
                emoji: '🐦‍🔥',
                state: `${formattedTime} (GMT+7)` // ${timeEmoji}
            }],
            status: 'online'
        });
    }, 15000); 

    // ==========================================
    // DYNAMIC CHANNEL CLOCK
    // ==========================================
    setInterval(async () => {
        try {
            const targetChannelId = '1529986124565446758';
            const timeChannel = client.channels.cache.get(targetChannelId);

            if (timeChannel) {
                const now = moment().tz('Asia/Bangkok');
                const timeString = `🕒 ${now.format('HH:mm')} (GMT+7)`;

                if (timeChannel.name !== timeString) {
                    await timeChannel.setName(timeString);
                }
            }
        } catch (error) {
            console.error(`[Clock] Failed to update time channel:`, error.message);
        }
    }, 6 * 60 * 1000); 

    // ==========================================
    // START YOUTUBE BACKGROUND CHECKER
    // ==========================================
    youtubeTracker(client);
    
  //  initFetchAccount(client);
    

}); // 👈 This closing bracket finishes the clientReady block

// --- 5. MESSAGE COMMAND LISTENER ---
client.on('messageCreate', async (message) => {
    if (message.author.bot) return;

    if (await personaChatbot(message)) return;
    if (await databaseTranslator(message)) return;

    const args = message.content.trim().split(/\s+/);
    const commandName = args.shift().toLowerCase();

    let command = client.messageCommands.get(commandName);
    if (!command) {
        command = client.messageCommands.find(cmd => cmd.aliases && cmd.aliases.includes(commandName));
    }
    
    if (!command) return;

    if (command.channels && command.channels.length > 0 && !command.channels.includes(message.channel.id)) {
        return;
    }

    try { 
        await command.execute(message, args, client); 
    } catch (error) { 
        console.error(`❌ Error executing ${commandName}:`, error); 
    }
});

// --- 6. STARTUP SEQUENCE ---
(async () => {
    try {
        if (process.env.MONGO_TOKEN) {
            await mongoose.connect(process.env.MONGO_TOKEN, { dbName: 'MyBotData' });
            console.log("✅ MongoDB Connected.");
        }
        await client.login(process.env.TOKEN);
    } catch (error) { 
        console.error("❌ Startup Error:", error); 
    }
})();
