import crypto from 'crypto';
import express from 'express';

const router = express.Router();

const REDIRECT_URI = 'https://rido-z.onrender.com/discord-oauth-callback';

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

// Step 2: Handle Discord's redirect back & push metadata
router.get('/discord-oauth-callback', async (req, res) => {
  const { code } = req.query;
  if (!code) return res.status(400).send('Missing OAuth2 code.');

  try {
    // Exchange code for the user's OAuth2 access token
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

    // Push the user's role connection metadata to Discord
    // Replace the metadata keys below with the exact keys you registered!
    const metadataRes = await fetch(
      `https://discord.com/api/v10/users/@me/applications/${process.env.DISCORD_CLIENT_ID}/role-connection`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${tokens.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          platform_name: 'Rido-Z',
          metadata: {
            is_verified: 1, // Must match your registered schema key & type
          },
        }),
      }
    );

    if (!metadataRes.ok) {
      console.error('Metadata update failed:', await metadataRes.text());
      return res.status(500).send('Failed to update role connection.');
    }

    res.send('Linked! You can close this tab and return to Discord.');
  } catch (err) {
    console.error(err);
    res.status(500).send('Internal server error.');
  }
});

export default router;