const { 
    Events, 
    ModalBuilder, 
    TextInputBuilder, 
    TextInputStyle, 
    ActionRowBuilder, 
    LabelBuilder,
    ContainerBuilder,
    TextDisplayBuilder,
    SeparatorBuilder,
    SeparatorSpacingSize,
    StringSelectMenuBuilder,
    StringSelectMenuOptionBuilder,
    MessageFlags,
    ButtonStyle,
    ButtonBuilder
} = require('discord.js');

const { Routes } = require('discord-api-types/v10');

const ConfigDB = require('../schema/CustomRoleConfig');
const UserRoleDB = require('../schema/CustomRoleUser');

const ANCHOR_ROLE_ID = '894154962685284362';
const BOUNDARY_ROLE_ID = '1552136781984436264'; 

// Cooldown Configuration
const EXEMPT_ROLES = ['792341624797265930', '837741275603009626', '1469705529306910753', '247950650942554133', '304683497983967232'];
const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const SIX_HOURS_MS = ONE_DAY_MS / 4;

function formatDiscordColor(hexString) {
    if (!hexString) return '';
    let clean = hexString.replace(/^#+/g, '').trim(); 
    if (clean.length === 3) {
        clean = clean.split('').map(c => c + c).join(''); 
    }
    return `#${clean.toUpperCase()}`; 
}

function intToHex(colorInt) {
    if (colorInt === null || colorInt === undefined || Number.isNaN(Number(colorInt))) return null;
    return `#${Number(colorInt).toString(16).padStart(6, '0').toUpperCase()}`;
}

function getRawModalValue(interaction, customId) {
    const rawComponents =
        interaction.components ||
        interaction.fields?.components ||
        [];

    for (const item of rawComponents) {
        // Inside a Label (type 18)
        if (item.type === 18 && item.component?.custom_id === customId) {
            return item.component.value ?? null;
        }
        // Fallback if discord.js camelCased customId
        if (item.type === 18 && item.component?.customId === customId) {
            return item.component.value ?? null;
        }
        // Fallback for ActionRow (type 1)
        if (item.type === 1 && Array.isArray(item.components)) {
            const match = item.components.find(
                c => c.custom_id === customId || c.customId === customId
            );
            if (match) return match.value ?? null;
        }
    }
    return null;
}

async function checkEnhancedRolePerk(guild) {
    try {
        const fetchedGuild = await guild.fetch();
        return fetchedGuild.features?.includes('ENHANCED_ROLE_COLORS');
    } catch {
        return guild.features?.includes('ENHANCED_ROLE_COLORS');
    }
}

function buildStyleSelectorComponents() {
    return [
        new ContainerBuilder()
            .addTextDisplayComponents(
                new TextDisplayBuilder().setContent("## <:brush:1551910052795908216> Select Custom Role Style"),
            )
            .addSeparatorComponents(
                new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true),
            )
            .addTextDisplayComponents(
                new TextDisplayBuilder().setContent("- **Solid**\n_You can pick one colour_\n- **Gradient **\n_You can pick two colours_"),
            )
            .addActionRowComponents(
                new ActionRowBuilder()
                    .addComponents(
                        new StringSelectMenuBuilder()
                            .setCustomId("7961861e646f4b8f9acccc9767c973ff")
                            .setPlaceholder("Solid & Gradient")
                            .addOptions(
                                new StringSelectMenuOptionBuilder()
                                    .setLabel("Solid")
                                    .setValue("3edc1c1c1bee48f6eac26b9555e5a408")
                                    .setEmoji({ name: "1️⃣" }),
                                new StringSelectMenuOptionBuilder()
                                    .setLabel("Gradient")
                                    .setValue("5ab448a89aa04452b6f1276f6853296c")
                                    .setEmoji({ name: "2️⃣" })
                            ),
                    ),
            ),
    ];
}

async function sendRoleModal(interaction, style) {
    const isGradient = style === 'gradient';
    const userRoleData = await UserRoleDB.findOne({ guildId: interaction.guildId, userId: interaction.user.id });
    const hasExistingRole = !!(userRoleData && userRoleData.roleId && !userRoleData.roleId.startsWith('deleted_'));

    const components = [];

    if (!hasExistingRole) {
        components.push({
            type: 18, // Label
            label: 'Custom Role Name',
            description: 'Enter your custom role name',
            component: {
                type: 4, // TextInput
                custom_id: 'role_name',
                style: 1, // Short
                placeholder: 'Tap to type...',
                max_length: 25,
                required: true
            }
        });
    }

    // Primary Color Picker (type: 28 wrapped in Label type: 18)
    components.push({
        type: 18, // Label
        label: isGradient ? 'Custom Role Primary Colour' : 'Custom Role Colour',
        description: isGradient? 'Pick your primary colour' : 'Pick your colour',
        component: {
            type: 28, // Color Picker
            custom_id: 'primary_color'
        }
    });

    // Secondary Color Picker (only for gradient)
    if (isGradient) {
        components.push({
            type: 18, // Label
            label: 'Custom Role Secondary Colour',
            description: 'Pick your secondary colour',
            component: {
                type: 28, // Color Picker
                custom_id: 'secondary_color'
            }
        });
    }

    return interaction.client.rest.post(
        Routes.interactionCallback(interaction.id, interaction.token),
        {
            body: {
                type: 9, // MODAL
                data: {
                    custom_id: `modal_role_${style}`,
                    title: `${style.charAt(0).toUpperCase() + style.slice(1)} Role`,
                    components
                }
            }
        }
    );
}

module.exports = {
    name: Events.InteractionCreate,
    async execute(interaction) {
        
        // 1. --- MANAGE CUSTOM ROLE BUTTON HANDLER ---
        if (interaction.isButton() && interaction.customId === '2a064e6b81774bcf9c6a2778c5e0ac21') {
            const config = await ConfigDB.findOne({ guildId: interaction.guildId });
            const member = interaction.member;

            const isBooster = member.premiumSince !== null;
            const hasBypassRole = config?.bypassedRoles.some(roleId => member.roles.cache.has(roleId));
            const isBypassUser = config?.bypassedUsers.includes(member.id);

            if (!isBooster && !hasBypassRole && !isBypassUser) {
                return interaction.reply({ 
                    content: "<:no:1551365724314935296> You need to boost our server with Discord Nitro first!!", 
                    ephemeral: true 
                });
            }

            const userRoleData = await UserRoleDB.findOne({ guildId: interaction.guildId, userId: interaction.user.id });
            const isExempt = interaction.member.roles.cache.some(role => EXEMPT_ROLES.includes(role.id));

            if (userRoleData && !isExempt) {
                const lastUpdated = userRoleData.lastUpdatedAt ? new Date(userRoleData.lastUpdatedAt).getTime() : 0;
                const now = Date.now();
                
                if (now - lastUpdated < SIX_HOURS_MS) {
                    const nextAvailable = Math.floor((lastUpdated + SIX_HOURS_MS) / 1000);
                    return interaction.reply({
                        content: `<:no:1551365724314935296> You can not manage your custom role currently! You can do this again <t:${nextAvailable}:R>.`,
                        ephemeral: true
                    });
                }
            }

            const hasActiveRole = !!(userRoleData && userRoleData.roleId && !userRoleData.roleId.startsWith('deleted_'));

            if (hasActiveRole) {
                const manageButtons = [
                    new ButtonBuilder()
                        .setStyle(ButtonStyle.Secondary)
                        .setLabel("Edit Role Name")
                        .setEmoji("1551910425254432809")
                        .setCustomId("f3866b946b8c488dda4de32a1e728009"),
                    new ButtonBuilder()
                        .setStyle(ButtonStyle.Secondary)
                        .setLabel("Change Role Style")
                        .setEmoji("1551901185735131146")
                        .setCustomId("7dcd1a8051764a7ef7e9d7b436ccec93"),
                ];

                const manageComponents = [
                    new ContainerBuilder()
                        .addTextDisplayComponents(
                            new TextDisplayBuilder().setContent("# <:pen:1551910425254432809> Manage Custom Role"),
                        )
                        .addSeparatorComponents(
                            new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true),
                        )
                        .addActionRowComponents(
                            new ActionRowBuilder().addComponents(manageButtons),
                        ),
                ];

                return interaction.reply({ 
                    components: manageComponents, 
                    flags: [MessageFlags.IsComponentsV2, MessageFlags.Ephemeral] 
                });
            }

            const hasEnhancedRoleStyle = await checkEnhancedRolePerk(interaction.guild);
            if (!hasEnhancedRoleStyle) {
                return sendRoleModal(interaction, 'solid');
            }

            return interaction.reply({ 
                components: buildStyleSelectorComponents(), 
                flags: [MessageFlags.IsComponentsV2, MessageFlags.Ephemeral]
            });
        }

        // 1b. --- EDIT ROLE NAME BUTTON HANDLER ---
        if (interaction.isButton() && interaction.customId === 'f3866b946b8c488dda4de32a1e728009') {
            const userRoleData = await UserRoleDB.findOne({ guildId: interaction.guildId, userId: interaction.user.id });
            const hasActiveRole = !!(userRoleData && userRoleData.roleId && !userRoleData.roleId.startsWith('deleted_'));

            if (!hasActiveRole) {
                return interaction.reply({
                    content: "<:no:1551365724314935296> You do not have an active custom role to edit.",
                    ephemeral: true
                });
            }

            const modal = new ModalBuilder()
                .setCustomId('modal_role_name_edit')
                .setTitle('Edit Role Name');

            const nameInput = new TextInputBuilder()
                .setCustomId('new_role_name')
                .setPlaceholder('Tap to type...')
                .setStyle(TextInputStyle.Short)
                .setMaxLength(25)
                .setRequired(true);

            const nameLabel = new LabelBuilder()
                .setLabel('Custom Role Name')
                .setDescription('Enter your new custom role name')
                .setTextInputComponent(nameInput);

            modal.addLabelComponents(nameLabel);
            return interaction.showModal(modal);
        }

        // 1c. --- CHANGE ROLE STYLE BUTTON HANDLER ---
        if (interaction.isButton() && interaction.customId === '7dcd1a8051764a7ef7e9d7b436ccec93') {
            const hasEnhancedRoleStyle = await checkEnhancedRolePerk(interaction.guild);

            if (!hasEnhancedRoleStyle) {
                return sendRoleModal(interaction, 'solid');
            }

            return interaction.update({ 
                components: buildStyleSelectorComponents(), 
                flags: [MessageFlags.IsComponentsV2]
            });
        }

        // 2. --- SELECT MENU HANDLER ---
        if (interaction.isStringSelectMenu() && interaction.customId === '7961861e646f4b8f9acccc9767c973ff') {
            const choice = interaction.values[0];
            const isGradient = choice === '5ab448a89aa04452b6f1276f6853296c';
            const selectedStyle = isGradient ? 'gradient' : 'solid';

            if (isGradient) {
                const hasEnhancedRoleStyle = await checkEnhancedRolePerk(interaction.guild);
                if (!hasEnhancedRoleStyle) {
                    return interaction.reply({ 
                        content: '<:no:1551365724314935296> Sorry, the **GRADIENT** role style is not currently available', 
                        ephemeral: true 
                    });
                }
            }

            return sendRoleModal(interaction, selectedStyle);
        }

        // 3. --- INITIAL DELETE BUTTON HANDLER ---
        if (interaction.isButton() && interaction.customId === 'a1e2a2b3a3044a5ab488f7d5e2558a8c') {
            await interaction.deferReply({ ephemeral: true });

            const userRoleData = await UserRoleDB.findOne({ guildId: interaction.guildId, userId: interaction.user.id });

            if (!userRoleData || !userRoleData.roleId || userRoleData.roleId.startsWith('deleted_')) {
                return interaction.editReply("<:no:1551365724314935296> You do not have a custom role yet");
            }

            const targetRole = interaction.guild.roles.cache.get(userRoleData.roleId);
            let actualPrimaryColor = targetRole ? targetRole.hexColor.toUpperCase() : formatDiscordColor(userRoleData.primaryColor);
            let actualSecondaryColor = userRoleData.secondaryColor ? formatDiscordColor(userRoleData.secondaryColor) : null;

            if (targetRole && targetRole.colors) {
                const secColorInt = targetRole.colors.secondaryColor ?? targetRole.colors.secondary_color;
                if (secColorInt !== undefined && secColorInt !== null) {
                    actualSecondaryColor = `#${secColorInt.toString(16).padStart(6, '0').toUpperCase()}`;
                }
            }

            const isGradient = userRoleData.style === 'gradient';
            let formattedColorText = `-# _Colour:_ \`${actualPrimaryColor}\``;
            
            if (isGradient && actualSecondaryColor) {
                formattedColorText = `-# _Primary Colour:_ \`${actualPrimaryColor}\`\n-# _Secondary Colour;_ \`${actualSecondaryColor}\``;
            }

            const confirmationComponents = [
                new ContainerBuilder()
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent("## <:trash:1551935964866150470> Delete Custom Role"),
                    )
                    .addSeparatorComponents(
                        new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true),
                    )
                    .addTextDisplayComponents(
                        new TextDisplayBuilder().setContent(`-# _Role:_ <@&${userRoleData.roleId}>\n${formattedColorText}`),
                    )
                    .addActionRowComponents(
                        new ActionRowBuilder()
                            .addComponents(
                                new ButtonBuilder()
                                    .setStyle(ButtonStyle.Success)
                                    .setLabel("Yes, I am sure")
                                    .setEmoji({ name: "✔️" })
                                    .setCustomId("c724df3843ac4653b315b3ceec12d4a0"),
                            ),
                    ),
            ];

            return interaction.editReply({ 
                components: confirmationComponents, 
                flags: [MessageFlags.IsComponentsV2] 
            });
        }

        // 3b. --- CONFIRM DELETE ---
        if (interaction.isButton() && interaction.customId === 'c724df3843ac4653b315b3ceec12d4a0') {
            try {
                const userRoleData = await UserRoleDB.findOne({ guildId: interaction.guildId, userId: interaction.user.id });

                if (!userRoleData || !userRoleData.roleId || userRoleData.roleId.startsWith('deleted_')) {
                    return interaction.reply({ 
                        content: "<:no:1551365724314935296> You do not have a custom role to delete.", 
                        ephemeral: true 
                    });
                }

                const targetRole = interaction.guild.roles.cache.get(userRoleData.roleId);
                let actualPrimaryColor = targetRole ? targetRole.hexColor.toUpperCase() : formatDiscordColor(userRoleData.primaryColor);
                let actualSecondaryColor = userRoleData.secondaryColor ? formatDiscordColor(userRoleData.secondaryColor) : null;

                if (targetRole && targetRole.colors) {
                    const secColorInt = targetRole.colors.secondaryColor ?? targetRole.colors.secondary_color;
                    if (secColorInt !== undefined && secColorInt !== null) {
                        actualSecondaryColor = `#${secColorInt.toString(16).padStart(6, '0').toUpperCase()}`;
                    }
                }

                const isGradient = userRoleData.style === 'gradient';
                let formattedColorText = `-# _Colour:_ \`${actualPrimaryColor}\``;
                if (isGradient && actualSecondaryColor) {
                    formattedColorText = `-# _Primary Colour:_ \`${actualPrimaryColor}\`\n-# _Secondary Colour:_ \`${actualSecondaryColor}\``;
                }

                const disabledComponents = [
                    new ContainerBuilder()
                        .addTextDisplayComponents(
                            new TextDisplayBuilder().setContent("## <:trash:1551935964866150470> Delete Custom Role"),
                        )
                        .addSeparatorComponents(
                            new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small).setDivider(true),
                        )
                        .addTextDisplayComponents(
                            new TextDisplayBuilder().setContent(`-# _Role:_ <@&${userRoleData.roleId}>\n${formattedColorText}`),
                        )
                        .addActionRowComponents(
                            new ActionRowBuilder()
                                .addComponents(
                                    new ButtonBuilder()
                                        .setStyle(ButtonStyle.Success)
                                        .setLabel("Yes, I am sure")
                                        .setEmoji({ name: "✔️" })
                                        .setCustomId("c724df3843ac4653b315b3ceec12d4a0")
                                        .setDisabled(true) 
                                ),
                        ),
                ];

                await interaction.update({ 
                    components: disabledComponents, 
                    flags: [MessageFlags.IsComponentsV2] 
                });

                if (targetRole) {
                    try {
                        await targetRole.delete("User deleted their custom role via panel");
                    } catch (error) {
                        console.error("Discord API Failed to delete role:", error);
                    }
                }

                userRoleData.roleId = `deleted_${interaction.user.id}`; 
                userRoleData.lastUpdatedAt = new Date();
                
                await userRoleData.save();

                return interaction.followUp({ 
                    content: "<:yes:1551365722729484370> Successfully deleted your custom role!", 
                    ephemeral: true 
                });

            } catch (error) {
                console.error("Database Save Error during deletion:", error);
                
                if (!interaction.replied && !interaction.deferred) {
                    return interaction.reply({ 
                        content: "<:no:1551365724314935296> An error occurred while deleting your role from the database. Please contact an admin.", 
                        ephemeral: true 
                    });
                } else {
                    return interaction.followUp({ 
                        content: "<:no:1551365724314935296> An error occurred while deleting your role from the database. Please contact an admin.", 
                        ephemeral: true 
                    });
                }
            }
        }

        // 4. --- EDIT NAME MODAL SUBMISSION HANDLER ---
        if (interaction.isModalSubmit() && interaction.customId === 'modal_role_name_edit') {
            await interaction.deferReply({ ephemeral: true });

            const rawName = interaction.fields.getTextInputValue('new_role_name');
            const userRoleData = await UserRoleDB.findOne({ guildId: interaction.guildId, userId: interaction.user.id });

            if (!userRoleData || !userRoleData.roleId || userRoleData.roleId.startsWith('deleted_')) {
                return interaction.editReply("<:no:1551365724314935296> You do not have an active custom role to edit.");
            }

            const targetRole = interaction.guild.roles.cache.get(userRoleData.roleId);
            if (!targetRole) {
                return interaction.editReply("<:no:1551365724314935296> Could not find your role on this server.");
            }

            const isBooster = interaction.member.premiumSince !== null;
            const prefix = isBooster ? '[booster]' : '[custom]';
            const cleanName = rawName.replace(/^(\[booster\]|\[custom\]|\(custom\))\s*/i, '').trim();
            const formattedName = `${prefix} ${cleanName}`;

            try {
                await targetRole.edit({ name: formattedName });

                userRoleData.lastUpdatedAt = new Date();
                await userRoleData.save();

                let successText = `<:yes:1551365722729484370> Successfully updated your ${targetRole} role to:\n`;
                successText += `-# _Role Name:_ ${formattedName}`;

                return interaction.editReply(successText);
            } catch (error) {
                console.error("Role Name Edit Error:", error);
                return interaction.editReply("<:no:1551365724314935296> Failed to update role name. Please ensure the bot has proper permissions.");
            }
        }

        // 5. --- STYLE MODAL SUBMISSION HANDLER ---
        if (interaction.isModalSubmit() && interaction.customId.startsWith('modal_role_')) {
            await interaction.deferReply({ ephemeral: true });

            const newStyle = interaction.customId.replace('modal_role_', ''); 
            
            if (newStyle === 'gradient') {
                const hasEnhancedRoleStyle = await checkEnhancedRolePerk(interaction.guild);
                if (!hasEnhancedRoleStyle) {
                    return interaction.editReply('<:no:1551365724314935296> Sorry, the **GRADIENT** role style is not currently available');
                }
            }

            const rawName = getRawModalValue(interaction, 'role_name');

            // Color picker returns a decimal RGB integer (e.g., 27699)
            const primaryColorRaw = getRawModalValue(interaction, 'primary_color');
            const primaryColorInt = primaryColorRaw !== null ? Number(primaryColorRaw) : null;
            const primaryColorHex = intToHex(primaryColorInt);

            let secondaryColorInt = null;
            let secondaryColorHex = null;
            if (newStyle === 'gradient') {
                const secondaryColorRaw = getRawModalValue(interaction, 'secondary_color');
                secondaryColorInt = secondaryColorRaw !== null ? Number(secondaryColorRaw) : null;
                secondaryColorHex = intToHex(secondaryColorInt);
            }

            if (primaryColorInt === null || Number.isNaN(primaryColorInt) || (newStyle === 'gradient' && (secondaryColorInt === null || Number.isNaN(secondaryColorInt)))) {
                return interaction.editReply("<:no:1551365724314935296> Could not read the selected colour value. Please try again.");
            }

            const anchorRole = interaction.guild.roles.cache.get(ANCHOR_ROLE_ID);
            const boundaryRole = interaction.guild.roles.cache.get(BOUNDARY_ROLE_ID);
            if (!anchorRole || !boundaryRole) return interaction.editReply("Error: Anchor or boundary role not found in the server.");

            const isBooster = interaction.member.premiumSince !== null;
            const prefix = isBooster ? '[booster]' : '[custom]';
            const targetPosition = isBooster ? anchorRole.position - 1 : boundaryRole.position + 1;

            let formattedName = null;
            if (rawName && rawName.trim().length > 0) {
                const cleanName = rawName.replace(/^(\[booster\]|\[custom\]|\(custom\))\s*/i, '');
                formattedName = `${prefix} ${cleanName}`;
            }

            const customColorsPayload = {
                primaryColor: primaryColorInt,
                secondaryColor: newStyle === 'gradient' ? secondaryColorInt : null,
                tertiaryColor: null
            };

            const userRoleData = await UserRoleDB.findOne({ guildId: interaction.guildId, userId: interaction.user.id });
            
            let targetRole;
            if (userRoleData && userRoleData.roleId && !userRoleData.roleId.startsWith('deleted_')) {
                targetRole = interaction.guild.roles.cache.get(userRoleData.roleId);
            }

            try {
                if (targetRole) {
                    const editPayload = {
                        colors: customColorsPayload,
                        permissions: [],
                        position: targetPosition 
                    };

                    if (formattedName) {
                        editPayload.name = formattedName;
                    }
                    
                    await targetRole.edit(editPayload);

                    userRoleData.style = newStyle;
                    userRoleData.primaryColor = primaryColorHex;
                    userRoleData.secondaryColor = secondaryColorHex;
                    userRoleData.lastUpdatedAt = new Date();
                    await userRoleData.save();

                    let successText = `<:yes:1551365722729484370> Successfully updated your ${targetRole} role to:\n`;
                    successText += `-# _Role Style:_ ${newStyle.charAt(0).toUpperCase() + newStyle.slice(1)}\n`;
                    
                    if (newStyle === 'gradient' && secondaryColorHex) {
                        successText += `-# _Primary Colour:_ \`${primaryColorHex}\`\n`;
                        successText += `-# _Secondary Colour:_ \`${secondaryColorHex}\``;
                    } else {
                        successText += `-# _Colour:_ \`${primaryColorHex}\``;
                    }

                    return interaction.editReply(successText);
                }

                targetRole = await interaction.guild.roles.create({
                    name: formattedName || `${prefix} Custom Role`,
                    colors: customColorsPayload,
                    permissions: [],
                    position: targetPosition, 
                    reason: `Custom role created by ${interaction.user.tag}`
                });

                await interaction.member.roles.add(targetRole);
                
                if (userRoleData) {
                    userRoleData.roleId = targetRole.id;
                    userRoleData.style = newStyle;
                    userRoleData.primaryColor = primaryColorHex;
                    userRoleData.secondaryColor = secondaryColorHex;
                    userRoleData.lastUpdatedAt = new Date();
                    await userRoleData.save();
                } else {
                    await UserRoleDB.create({
                        guildId: interaction.guildId,
                        userId: interaction.user.id,
                        roleId: targetRole.id,
                        style: newStyle,
                        primaryColor: primaryColorHex,
                        secondaryColor: secondaryColorHex,
                        lastUpdatedAt: new Date()
                    });
                }

                return interaction.editReply(`<:yes:1551365722729484370> Successfully created your custom role as ${targetRole}`);

            } catch (error) {
                console.error("Custom Role Error:", error);
                return interaction.editReply("<:no:1551365724314935296> Failed to apply your custom role colour. Please try again.");
            }
        }
    }
};