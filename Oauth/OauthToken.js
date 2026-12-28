const path = require("path");
const fs = require("fs");
require("dotenv").config({ path: path.join(__dirname, "../.env") });

const {
    CLIENT_ID,
    CLIENT_SECRET,
    REFRESH_TOKEN,
    REDIRECT_URI = "http://localhost:3000/auth/zoho/callback",
    ZOHO_ACCOUNTS_URL = "https://accounts.zoho.com",
} = process.env;

const TOKEN_FILE = path.join(__dirname, "../.zoho-token.json");
const SCOPES = [
    "ZohoInventory.items.CREATE",
    "ZohoInventory.items.READ",
    "ZohoInventory.items.UPDATE",
    "ZohoInventory.items.ALL",
    "ZohoInventory.compositeitems.READ",
    "ZohoInventory.compositeitems.CREATE",
    "ZohoInventory.compositeitems.UPDATE",
].join(",");

let accessToken = "";
let expiresAt = 0;
let refreshToken = loadRefreshToken();
let pendingRefresh = null;

// A saved file (from the latest authorization) wins over the env variable
function loadRefreshToken() {
    try {
        return JSON.parse(fs.readFileSync(TOKEN_FILE, "utf8")).refresh_token;
    } catch {
        return REFRESH_TOKEN || "";
    }
}

function saveRefreshToken(token) {
    try {
        fs.writeFileSync(TOKEN_FILE, JSON.stringify({ refresh_token: token }), { mode: 0o600 });
    } catch (e) {
        console.error("Could not save refresh token:", e.message);
    }
}

function setAccessToken(data) {
    accessToken = data.access_token;
    // renew 60 seconds early
    expiresAt = Date.now() + (data.expires_in - 60) * 1000;
}

async function requestToken(params) {
    const response = await fetch(`${ZOHO_ACCOUNTS_URL}/oauth/v2/token`, {
        method: "POST",
        body: new URLSearchParams({
            client_id: CLIENT_ID,
            client_secret: CLIENT_SECRET,
            ...params,
        }),
    });
    const data = await response.json();

    // Zoho can return HTTP 200 with an "error" field
    if (!response.ok || data.error || !data.access_token) {
        throw new Error(`Zoho OAuth error: ${data.error || response.statusText}`);
    }
    return data;
}

function getAuthUrl(state) {
    const params = new URLSearchParams({
        response_type: "code",
        client_id: CLIENT_ID,
        scope: SCOPES,
        redirect_uri: REDIRECT_URI,
        access_type: "offline",
        prompt: "consent",
        state,
    });
    return `${ZOHO_ACCOUNTS_URL}/oauth/v2/auth?${params}`;
}

// First time only: authorization code -> access token + refresh token
async function exchangeCode(code) {
    const data = await requestToken({
        grant_type: "authorization_code",
        redirect_uri: REDIRECT_URI,
        code,
    });
    if (!data.refresh_token) {
        throw new Error("Zoho did not return a refresh token");
    }
    refreshToken = data.refresh_token;
    saveRefreshToken(refreshToken);
    setAccessToken(data);
}

// Every other time: cached token, or a new one from the refresh token
async function getAccessToken() {
    if (accessToken && Date.now() < expiresAt) return accessToken;

    if (!refreshToken) {
        throw new Error("Zoho is not connected. Open /auth/zoho/connect first.");
    }

    // Requests arriving together share one refresh call
    if (!pendingRefresh) {
        pendingRefresh = requestToken({
            grant_type: "refresh_token",
            refresh_token: refreshToken,
        })
            .then(setAccessToken)
            .finally(() => { pendingRefresh = null; });
    }
    await pendingRefresh;
    return accessToken;
}

module.exports = { getAccessToken, getAuthUrl, exchangeCode };