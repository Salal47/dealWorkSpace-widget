const express = require("express");
const { getAccessToken,Set_Code } = require("./../Oauth/OauthToken");
const syncRouter = express.Router();
const config = require("../config/config");
const {
    createInventoryItem,
    updateProductMeta,
    updateInventoryItem,
    Create_Group_item,
    update_Group_item,
    CreateGroupItem
} = require("../service/InventoryCrud");

syncRouter.get("/testSync" , async (req , res)=>{
    res.send("Sync Is Working!");
})


syncRouter.post("/createItem", async (req, res) => {
    console.log("Zoho Create-Item Is Called!", req.body);

    try {
        const { product_id, meta_data = [] } = req.body;

        if (!product_id) {
            return res.status(400).json({ success: false, error: "product_id is missing" });
        }

        // Don't create a duplicate if the product is already linked
        const existing = meta_data.find(m => m.key === "zoho_item_id" && m.value);
        if (existing) {
            return res.status(409).json({
                success: false,
                error: "Product is already linked to a Zoho item",
                item_id: existing.value
            });
        }

        const accessToken = await getAccessToken();
        const response = await createInventoryItem(req.body, accessToken, config.organID);

        if (!response.success) {
            return res.status(502).json(response);
        }

        const metaResult = await updateProductMeta(product_id, [
            { key: "zoho_item_id", value: String(response.item_id) }
        ]);

        if (!metaResult.success) {
            return res.status(502).json({
                success: false,
                error: "Item created in Zoho, but linking it in WooCommerce failed: " + metaResult.error,
                item_id: response.item_id
            });
        }

        res.status(201).json(response);
    } catch (e) {
        console.error("createItem error:", e);
        res.status(500).json({ success: false, error: e.message });
    }
});

syncRouter.put("/updateItem", async (req, res) => {
    console.log("Zoho Update-Item Is Called!", req.body);

    try {
        const accessToken = await getAccessToken();
        const response = await updateInventoryItem(req.body, accessToken, config.organID);
        res.status(response.success ? 200 : 502).json(response);
    } catch (e) {
        console.error("updateItem error:", e);
        res.status(500).json({ success: false, error: e.message });
    }
});


syncRouter.post("/createGroupedItem", async (req, res) => {
    console.log("Zoho Update-Item Is Called!", req.body);

    try {
        let access_token =  await getAccessToken();
        console.log("Search is called: " ,access_token);
        if(!req.body){
            return res.send(400).send("body Is Empty");
        }
        let data = req.body;
        let response = await Create_Group_item(data, access_token ,config.organID);
        console.log("Response : " , response);
        res.status(200).json(response);
    } catch (e) {
        console.error("updateItem error:", e);
        res.status(500).json({ success: false, error: e.message });
    }
});






syncRouter.put("/UpdateGroupedItem", async (req, res) => {
    console.log("Zoho Update-Item Is Called!", req.body);

    try {
        let access_token =  await getAccessToken();
        console.log("Search is called: " ,access_token);
        if(!req.body){
            return res.send(400).send("body Is Empty");
        }
        let data = req.body;
        let response = await update_Group_item(data, access_token ,config.organID);
        console.log("Response : " , response);
        res.status(200).json(response);
    } catch (e) {
        console.error("updateItem error:", e);
        res.status(500).json({ success: false, error: e.message });
    }
});


syncRouter.post("/UpdateVariableItem", async (req, res) => {
    console.log("Zoho Update-Variable - Item Is Called!", req.body);

    try {
        let access_token =  await getAccessToken();
        console.log("Search is called: " ,access_token);
        console.log("Body: " , req.body);
        res.status(200).json({
            ok:"ok"
        });
    } catch (e) {
        console.error("updateItem error:", e);
        res.status(500).json({ success: false, error: e.message });
    }
});


syncRouter.post("/createVariableItem", async (req, res) => {
    console.log("Zoho Create Variable-Item Is Called!", req.body);
    req.body.variations.forEach(element => {
        element.attributes.forEach(e=>{
            console.log("E: ", e); 
        })
    });

    try {
        let access_token =  await getAccessToken();
        console.log("Body: " , req.body);
        let response = await CreateGroupItem(req.body , access_token , config.organID);
        res.status(200).json(res);
    } catch (e) {
        console.error("updateItem error:", e);
        res.status(500).json({ success: false, error: e.message });
    }
});


module.exports= syncRouter;