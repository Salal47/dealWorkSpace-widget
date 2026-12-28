const path = require("path");
const fs = require("fs");
require("dotenv").config({ path: path.join(__dirname, "../.env") });
const express = require("express");
const crypto = require("crypto");
const { getAuthUrl, exchangeCode } = require("../Oauth/OauthToken");
const router = express.Router();
let expectedState = "";

// Open once: /auth/zoho/connect?key=YOUR_SETUP_KEY
router.get("/connect", (req, res) => {
    console.log("process.env.SETUP_KEY: ", process.env.SETUP_KEY);
    expectedState = crypto.randomBytes(16).toString("hex");
    res.redirect(getAuthUrl(expectedState));
});

router.get("/callback", async (req, res) => {
    const { code, state, error } = req.query;

    if (error) return res.status(400).json({ success: false, error });
    if (!code || !expectedState || state !== expectedState) {
        return res.status(400).json({ success: false, error: "Invalid code or state" });
    }
    expectedState = "";

    try {
        await exchangeCode(code);
        // Tokens are never sent to the browser or logged
        res.json({ success: true, message: "Zoho connected" });
    } catch (e) {
        console.error(e.message);
        res.status(502).json({ success: false, error: e.message });
    }
});

module.exports = router;