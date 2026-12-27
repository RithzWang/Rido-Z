const crypto = require('crypto');
const express = require('express');

const router = express.Router();
const REDIRECT_URI = 'https://rido-z.onrender.com/discord-oauth-callback';

// Put your Discord User ID(s) here so ONLY your accounts can get the role
const ALLOWED_USER_IDS = [
  '792341624797265930',
  '837741275603009626',
  '304683497983967232',
  '247950650942554133',
];

// Step 1: Redirect user to Discord OAuth2
router.get('/linked-role', (req, res) => {
  const state = crypto.randomUUID();

  const url = new URL('https://discord.com/api/oauth2/authorize');
  url.searchParams.set('client_id', process.env.DISCORD_CLIENT_ID);
  url.searchParams.set('redirect_uri', REDIRECT_URI);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'role_connections.write identify');
  url.searchParams.set('state', state);

  res.redirect(url.toString());
});

// Step 2: Handle Discord's redirect back
router.get('/discord-oauth-callback', async (req, res) => {
  const { code } = req.query;
  if (!code) return res.status(400).send('Missing OAuth2 code.');

  try {
    // Exchange code for access token
    const tokenRes = await fetch('https://discord.com/api/v10/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: process.env.DISCORD_CLIENT_ID,
        client_secret: process.env.DISCORD_CLIENT_SECRET,
        grant_type: 'authorization_code',
        code,
        redirect_uri: REDIRECT_URI,
      }),
    });

    const tokens = await tokenRes.json();
    if (!tokens.access_token) {
      console.error('Token exchange failed:', tokens);
      return res.status(400).send('Failed to get access token.');
    }

    // Check who is trying to link
    const userRes = await fetch('https://discord.com/api/v10/users/@me', {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    const user = await userRes.json();

    // Block anyone not in your 4 allowed IDs BEFORE linking them
    if (!ALLOWED_USER_IDS.includes(user.id)) {
      return res.status(403).send("This Linked Role is for Rido's accounts only.");
    }

    // Connect the account with no metadata
    const metadataRes = await fetch(
      `https://discord.com/api/v10/users/@me/applications/${process.env.DISCORD_CLIENT_ID}/role-connection`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${tokens.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          platform_name: '#@%**',
         // platform_username: 'it only belongs to ritz',
          metadata: {
            ridos_account_only: 1,
            },
        }),
      }
    );

    if (!metadataRes.ok) {
      console.error('Role connection update failed:', await metadataRes.text());
      return res.status(500).send('Failed to update role connection.');
    }

    res.send('Linked! You can close this tab and return to Discord.');
  } catch (err) {
    console.error(err);
    res.status(500).send('Internal server error.');
  }
});

module.exports = router;