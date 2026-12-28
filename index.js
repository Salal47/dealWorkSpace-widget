require("dotenv").config();
const express = require("express");
const syncRouter = require("./Routes/appSync");
const zohoAuthRouter = require("./Routes/zohoAuth");

const app = express();

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/auth/zoho", zohoAuthRouter);
app.use("/sync", syncRouter);

app.get("/test", (req, res) => {
    res.status(200).json({
        success: true,
        message: "Hello! My Express server is running on Zoho Catalyst AppSail."
    });
});

const PORT = process.env.X_ZOHO_CATALYST_LISTEN_PORT || 3000;

app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
});