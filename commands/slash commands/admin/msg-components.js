const {
    SlashCommandBuilder,
    PermissionFlagsBits,
    ChannelType,
    MessageFlags,
} = require('discord.js');

// All message-capable channel types, excluding Voice & Stage Voice
const NON_VOICE_CHANNELS = [
    ChannelType.GuildText,
    ChannelType.GuildAnnouncement,
    ChannelType.PublicThread,
    ChannelType.PrivateThread,
    ChannelType.AnnouncementThread,
    ChannelType.GuildForum, // Note: you can only send/edit messages inside threads of a forum
    ChannelType.GuildMedia,
];

// Helper to parse and validate the JSON array
const parseComponentsJson = (rawJson) => {
    try {
        const parsed = JSON.parse(rawJson);
        if (!Array.isArray(parsed)) {
            return { error: 'THE JSON MUST BE AN ARRAY `[...]` OF COMPONENTS.' };
        }
        return { data: parsed };
    } catch (error) {
        return { error: `INVALID JSON: \`${error.message}\`` };
    }
};

module.exports = {
    data: new SlashCommandBuilder()
        .setName('msg-components')
        .setDescription('Send or edit messages using Discord Components V2')
        .setDMPermission(false)
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)

        // --- SEND SUBCOMMAND ---
        .addSubcommand(sub => sub
            .setName('send')
            .setDescription('Send a message from raw JSON')
            .addStringOption(opt => opt
                .setName('json')
                .setDescription('The raw JSON array for components')
                .setRequired(true)
            )
            .addChannelOption(opt => opt
                .setName('channel')
                .setDescription('Target Channel (defaults to current channel)')
                .addChannelTypes(...NON_VOICE_CHANNELS)
                .setRequired(false)
            )
            .addAttachmentOption(opt => opt
                .setName('file')
                .setDescription('Optional file if your JSON uses attachment://')
                .setRequired(false)
            )
        )

        // --- EDIT SUBCOMMAND ---
        .addSubcommand(sub => sub
            .setName('edit')
            .setDescription('Edit an existing bot message using raw JSON')
            .addStringOption(opt => opt
                .setName('message_id')
                .setDescription('Message ID')
                .setRequired(true)
            )
            .addStringOption(opt => opt
                .setName('json')
                .setDescription('The new raw JSON array for components')
                .setRequired(true)
            )
            .addChannelOption(opt => opt
                .setName('channel')
                .setDescription('Channel the message is in (defaults to current channel)')
                .addChannelTypes(...NON_VOICE_CHANNELS)
                .setRequired(false)
            )
            .addAttachmentOption(opt => opt
                .setName('file')
                .setDescription('Optional new file if your JSON uses attachment://')
                .setRequired(false)
            )
        ),

    async execute(interaction) {
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        // Admin Check
        if (!interaction.member.permissions.has(PermissionFlagsBits.Administrator)) {
            return interaction.editReply({
                content: '<:no:1528709599740559415> YOU DO NOT HAVE PERMISSION TO DO THAT'
            });
        }

        const subcommand = interaction.options.getSubcommand();
        const rawJson = interaction.options.getString('json');
        const attachment = interaction.options.getAttachment('file');
        let targetChannel = interaction.options.getChannel('channel') || interaction.channel;

        const { data: parsedComponents, error: jsonError } = parseComponentsJson(rawJson);
        if (jsonError) {
            return interaction.editReply({
                content: `<:no:1528709599740559415> ${jsonError}`
            });
        }

        try {
            targetChannel = await interaction.guild.channels.fetch(targetChannel.id);

            if (!targetChannel?.isTextBased?.() || targetChannel.isVoiceBased?.()) {
                return interaction.editReply({
                    content: '<:no:1528709599740559415> THAT CHANNEL DOES NOT SUPPORT SENDING OR EDITING MESSAGES DIRECTLY.'
                });
            }

            const payload = {
                components: parsedComponents,
                flags: MessageFlags.IsComponentsV2,
            };

            if (attachment) {
                payload.files = [attachment];
            }

            // ==================== SEND ====================
            if (subcommand === 'send') {
                const sentMessage = await targetChannel.send(payload);
                await interaction.editReply({
                    content: `<:yes:1528709597647470615> MESSAGE SENT TO ${targetChannel} ([Jump to message](${sentMessage.url}))`
                });
            }

            // ==================== EDIT ====================
            else if (subcommand === 'edit') {
                const messageId = interaction.options.getString('message_id').trim();
                const messageToEdit = await targetChannel.messages.fetch(messageId);

                if (messageToEdit.author.id !== interaction.client.user.id) {
                    return interaction.editReply({
                        content: '<:no:1528709599740559415> I CAN ONLY EDIT MY OWN MESSAGES'
                    });
                }

                await messageToEdit.edit(payload);
                await interaction.editReply({
                    content: `<:yes:1528709597647470615> MESSAGE HAS BEEN **EDITED** ([Jump to message](${messageToEdit.url}))`
                });
            }

        } catch (error) {
            console.error(error);
            await interaction.editReply({
                content: `<:no:1528709599740559415> ERROR: \`${error.message}\``
            });
        }
    },
};