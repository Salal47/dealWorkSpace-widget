
const { error } = require("console");
const { response } = require("express");
const fs = require("fs");



async function createInventoryItem(data, accessToken, orgId) {
    const baseUrl = "https://www.zohoapis.com/inventory/v1";

    try {
        console.log("========== ITEM CREATION STARTED ==========");
        console.log("Product:", data);

        // 1. Validate product
        if (!data || !data.name) {
            throw new Error("Product name is missing");
        }

        const headers = {
            Authorization: `Zoho-oauthtoken ${accessToken}`
        };

        // 2. Prepare item details
        const itemPayload = {
            name: data.name,
            rate: Number(data.price || 0),
            sku: data.sku || "",
            description: (data.description || "").replace(/<[^>]*>/g, ""),
            product_type: "goods",
            item_type: "inventory"
        };

        console.log("Item Payload:", itemPayload);

        // 3. Create item
        const createResponse = await fetch(
            `${baseUrl}/items?organization_id=${orgId}`,
            {
                method: "POST",
                headers: {
                    ...headers,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(itemPayload)
            }
        );

        const createResult = await createResponse.json();

        console.log("Create Response:", createResult);

        if (!createResponse.ok || createResult.code !== 0) {
            throw new Error(JSON.stringify(createResult));
        }

        const itemId = createResult.item.item_id;

        console.log("Item Created:", itemId);

        // 4. Upload featured image
        let imageError = null;
        try {
            await uploadItemImages(itemId, data, accessToken, orgId);
        } catch (e) {
            imageError = e.message;
            console.error("IMAGE ERROR:", imageError);
        }

        console.log("========== ITEM CREATION COMPLETED ==========");

        return {
            success: true,
            item_id: itemId,
            item: createResult.item
        };

    } catch (error) {
        console.error("ERROR:", error.message);

        return {
            success: false,
            error: error.message
        };
    }
}


async function updateProductMeta(productId, metaData) {
    const storeUrl = process.env.WOOCOMMERCE_STORE_URL;
    const consumerKey = process.env.WOOCOMMERCE_CONSUMER_KEY;
    const consumerSecret = process.env.WOOCOMMERCE_CONSUMER_SECRET;

    try {
        console.log("========== WOOCOMMERCE META UPDATE ==========");

        if (!storeUrl || !consumerKey || !consumerSecret) {
            throw new Error("WooCommerce environment variables are missing");
        }

        if (!productId || !Array.isArray(metaData)) {
            throw new Error("Invalid product ID or metadata");
        }

        const credentials = Buffer.from(
            `${consumerKey}:${consumerSecret}`
        ).toString("base64");

        const response = await fetch(
            `${storeUrl.replace(/\/+$/, "")}/wp-json/wc/v3/products/${productId}`,
            {
                method: "PUT",
                headers: {
                    "Authorization": `Basic ${credentials}`,
                    "Content-Type": "application/json",
                    "Accept": "application/json"
                },
                body: JSON.stringify({ meta_data: metaData })
            }
        );

        const text = await response.text();

        let result;
        try {
            result = JSON.parse(text);
        } catch {
            throw new Error(
                `WooCommerce returned non-JSON (HTTP ${response.status}): ${text.slice(0, 200)}`
            );
        }

        if (!response.ok) {
            throw new Error(JSON.stringify(result));
        }

        console.log("Product metadata updated successfully!");

        return {
            success: true,
            product_id: result.id,
            meta_data: result.meta_data
        };

    } catch (error) {
        console.error("Metadata Update Error:", error.message);

        return {
            success: false,
            error: error.message
        };
    }
}




async function updateInventoryItem(data, accessToken, orgId) {
    const baseUrl = "https://www.zohoapis.com/inventory/v1";

    try {
        console.log("========== UPDATE ITEM STARTED ==========");
        console.log("PAYLOAD:", data);

        // ---------- 1. Validate Payload ----------
        if (!data || !data.product_id) {
            throw new Error("WooCommerce Product ID is missing");
        }

        console.log("PRODUCT ID:", data.product_id);
        console.log("PRODUCT NAME:", data.name);

        // ---------- 2. Extract Zoho Item ID ----------
        let itemId = "";

        for (const meta of data.meta_data || []) {
            console.log("META KEY:", meta.key);

            if (meta.key === "zoho_item_id") {
                itemId = String(meta.value || "");
                break;
            }
        }

        if (!itemId) {
            throw new Error("Zoho Inventory Item ID not found in metadata");
        }

        console.log("ZOHO INVENTORY ITEM ID:", itemId);

        const headers = {
            Authorization: `Zoho-oauthtoken ${accessToken}`
        };

        // ---------- 3. Prepare Item Update ----------
        const itemPayload = {
            name: data.name,
            sku: data.sku || "",
            description: (data.description || "")
                .replace(/<[^>]*>/g, "")
        };

        if (data.price !== undefined && data.price !== "") {
            itemPayload.rate = Number(data.price);
        }

        console.log("UPDATE PAYLOAD:", itemPayload);

        // ---------- 4. Update Inventory Item ----------
        const updateResponse = await fetch(
            `${baseUrl}/items/${itemId}?organization_id=${orgId}`,
            {
                method: "PUT",
                headers: {
                    ...headers,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(itemPayload)
            }
        );

        const updateResult = await updateResponse.json();

        console.log("ITEM UPDATE RESPONSE:", updateResult);

        if (!updateResponse.ok || updateResult.code !== 0) {
            throw new Error(
                "Inventory item update failed: " +
                JSON.stringify(updateResult)
            );
        }

        console.log("Inventory item updated successfully!");

        // ---------- 5. Collect Featured + Gallery Images ----------
        console.log("========== IMAGE SYNC STARTED ==========");

        const imageUrls = [];

        if (data.featured_image) {
            imageUrls.push(data.featured_image);
        }

        for (const galleryUrl of data.gallery_images || []) {
            if (galleryUrl) {
                imageUrls.push(galleryUrl);
            }
        }

        console.log("TOTAL IMAGES:", imageUrls.length);

        // ---------- 6. Download Images ----------
        const imageFiles = [];

        for (const imgUrl of imageUrls) {
            console.log("DOWNLOADING:", imgUrl);

            const imageResponse = await fetch(imgUrl);

            if (!imageResponse.ok) {
                throw new Error("Image download failed: " + imgUrl);
            }

            const imageBlob = await imageResponse.blob();

            if (imageBlob.size > 7 * 1024 * 1024) {
                throw new Error("Image exceeds 7 MB: " + imgUrl);
            }

            const contentType = imageBlob.type || "image/jpeg";

            const extension = {
                "image/jpeg": "jpg",
                "image/png": "png",
                "image/gif": "gif",
                "image/webp": "webp",
                "image/bmp": "bmp"
            }[contentType];

            if (!extension) {
                throw new Error("Unsupported image type: " + contentType);
            }

            imageFiles.push({
                blob: imageBlob,
                filename: `product-${imageFiles.length + 1}.${extension}`
            });

            console.log(
                "DOWNLOADED:",
                imageFiles[imageFiles.length - 1].filename,
                imageBlob.size
            );
        }

        // ---------- 7. Replace Existing Images ----------
        if (imageFiles.length > 0) {
            const formData = new FormData();

            for (const file of imageFiles) {
                formData.append(
                    "image",
                    file.blob,
                    file.filename
                );
            }

            const imageUrl = new URL(
                `${baseUrl}/items/${itemId}/images`
            );

            imageUrl.searchParams.set("organization_id", orgId);
            imageUrl.searchParams.set("remove_all", "true");
            imageUrl.searchParams.set("update_primary_image", "true");

            const imageResponse = await fetch(imageUrl, {
                method: "POST",
                headers,
                body: formData
            });

            const imageResult = await imageResponse.json();

            console.log("IMAGE UPDATE RESPONSE:", imageResult);

            if (!imageResponse.ok || imageResult.code !== 0) {
                throw new Error(
                    "Image update failed: " +
                    JSON.stringify(imageResult)
                );
            }

            console.log("All images updated successfully!");
        } else {
            console.log("No images found. Image update skipped.");
        }

        console.log("========== UPDATE COMPLETED ==========");

        return {
            success: true,
            product_id: data.product_id,
            item_id: itemId,
            message: "Inventory item updated successfully"
        };

    } catch (error) {
        console.error("UPDATE ERROR:", error.message);

        return {
            success: false,
            error: error.message
        };
    }
}




async function uploadItemImages(itemId, data, accessToken, orgId) {
    const urls = [data.featured_image, ...(data.gallery_images || [])].filter(Boolean);
    if (!urls.length) return;

    const types = {
        "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif",
        "image/webp": "webp", "image/bmp": "bmp"
    };
    const formData = new FormData();

    for (const [i, url] of urls.entries()) {
        const res = await fetch(url);
        if (!res.ok) throw new Error("Image download failed: " + url);

        const blob = await res.blob();
        const ext = types[blob.type];
        if (!ext) throw new Error(`Unsupported image type "${blob.type}": ${url}`);
        if (blob.size > 7 * 1024 * 1024) throw new Error("Image exceeds 7 MB: " + url);

        formData.append("image", blob, `product-${i + 1}.${ext}`);
    }

    const endpoint = new URL(`https://www.zohoapis.com/inventory/v1/items/${itemId}/images`);
    endpoint.searchParams.set("organization_id", orgId);
    endpoint.searchParams.set("remove_all", "true");
    endpoint.searchParams.set("update_primary_image", "true");

    const response = await fetch(endpoint, {
        method: "POST",
        headers: { Authorization: `Zoho-oauthtoken ${accessToken}` },
        body: formData
    });
    const result = await response.json();
    console.log("IMAGE UPLOAD RESPONSE:", result);

    if (!response.ok || result.code !== 0) {
        throw new Error("Image upload failed: " + JSON.stringify(result));
    }
}





async function searchItemInventory(product_name, accessToken, orgId) {
    const baseUrl = "https://www.zohoapis.com/inventory/v1";

    try {

        const headers = {
            Authorization: `Zoho-oauthtoken ${accessToken}`
        };

        // 3. Create item
        let response = await fetch(
            `${baseUrl}/items?organization_id=${orgId}&search_text=${product_name}`,
            {
                method: "GET",
                headers: {
                    ...headers,
                    "Content-Type": "application/json"
                },
            }
        );

        response = await response.json();

        return response;

    } catch (error) {
        console.error("ERROR:", error.message);

        return {
            success: false,
            error: error.message
        };
    }
}


async function searchCompositeItem(product_name, accessToken, orgId) {
    const baseUrl = "https://www.zohoapis.com/inventory/v1/compositeitems";

    try {

        const headers = {
            Authorization: `Zoho-oauthtoken ${accessToken}`
        };

        // 3. Create item
        let response = await fetch(
            `${baseUrl}?organization_id=${orgId}&search_text=${encodeURIComponent(product_name)}`,
            {
                method: "GET",
                headers: {
                    ...headers,
                    "Content-Type": "application/json"
                },
            }
        );

        response = await response.json();

        return response;

    } catch (error) {
        console.error("ERROR:", error.message);

        return {
            success: false,
            error: error.message
        };
    }
}

async function found_items(items, acces_token , orgnID){
    let new_items = await Promise.all(items.map(async (i)=>{
        let inventory_item = await searchItemInventory(i.name , acces_token, orgnID);
        if(inventory_item["items"].length > 0 ){
            i["Found"] = true;
            i["zoho_item_id"] = inventory_item.items[0].item_id;
        }
        else{
            i["Found"] = false;
        }
        return i;

    }))
    return new_items;
}

async function Create_Group_item(data, access_Token,orgnID ){
    let zoho_items  = await found_items(data.child_products , access_Token , orgnID);
    let group_items = await Promise.all(zoho_items.map(async (i)=>{
        if(i["Found"]){
            return {
                item_id:i.zoho_item_id,
                name: i.name,
                sku:i.sku,
                quantity:1
            }
        }else{
            let response = await createInventoryItem(i , access_Token , orgnID);
            const metaResult = await updateProductMeta(i.product_id, [
            { key: "zoho_item_id", value: String(response.item_id) }]);
            return {
                item_id:response.item_id,
                name: i.name,
                sku:i.sku,
                quantity:1
            }
        }
    }))
    const payload = {
        name:data.name,
        description:data.description,
        sku: data.sku,
        item_type: "inventory",
        rate: data.rate,
        mapped_items:group_items

    }
    const headers = {
            Authorization: `Zoho-oauthtoken ${access_Token}`
    };
    let response = await fetch(`https://www.zohoapis.com/inventory/v1/compositeitems?organization_id=${orgnID}` ,{

        headers: {
                ...headers,
                "Content-Type": "application/json"
        },
        method:"POST",
        body:JSON.stringify(payload)
    })
    if(response.code == 0){
        let image_Response = await uploadItemImages(response.composite_item.composite_item_id , data , access_Token ,orgnID );
        console.log("Image: " , image_Response);
    }
    response = await response.json();
    return response ;
}


async function update_Group_item(data, access_Token,orgnID ){
    let zohoCompsiteItem = await searchCompositeItem(data.name , access_Token , orgnID);
    zohoCompsiteItem = zohoCompsiteItem.composite_items[0];
    console.log("Composite Found: " ,zohoCompsiteItem);
    if (!zohoCompsiteItem) {
        throw new error("Compiste Not found! ");
    };
    let zoho_items  = await found_items(data.child_products , access_Token , orgnID);
    let group_items = await Promise.all(zoho_items.map(async (i)=>{
        if(i["Found"]){
            return {
                item_id:i.zoho_item_id,
                name: i.name,
                sku:i.sku,
                quantity:1
            }
        }else{
            let response = await createInventoryItem(i , access_Token , orgnID);
            const metaResult = await updateProductMeta(i.product_id, [
            { key: "zoho_item_id", value: String(response.item_id) }]);
            return {
                item_id:response.item_id,
                name: i.name,
                sku:i.sku,
                quantity:1
            }
        }
    }))
    const payload = {
        name:data.name,
        description:data.description,
        sku: data.sku,
        item_type: "inventory",
        rate: data.rate,
        combo_type: zohoCompsiteItem.combo_type,
        mapped_items:group_items

    }
    const headers = {
            Authorization: `Zoho-oauthtoken ${access_Token}`
    };
    let response = await fetch(`https://www.zohoapis.com/inventory/v1/compositeitems/${zohoCompsiteItem.composite_item_id}?organization_id=${orgnID}` ,{

        headers: {
                ...headers,
                "Content-Type": "application/json"
        },
        method:"PUT",
        body:JSON.stringify(payload)
    })
    let image_Response = await uploadItemImages(zohoCompsiteItem.composite_item_id , data , access_Token ,orgnID );
    response = await response.json();
    console.log("Image: " , image_Response);
    return response ;
}


function create_items(variations){
    return variations.map((m)=>{


        const item = {
            name:m.name,
            sku:m.sku,
            rate:m.price,
            purchase_rate:m.price
        };
        m.attributes.forEach((element, index) => {
            item[`attribute_option_name${index+1}`] = element.value;
        });

        return item;

    })
    
}

async function CreateGroupItem(data , access_token , orgID){
    let variations = create_items(data.variations);
    const groupItem = {
        group_name:data.name,
        unit:"qty",
        items: variations
        
    }
    data.attributes.forEach((ele , index)=>{
        groupItem[`attribute_name${index+1}`] = ele.name;
    })
    let all_attr = data.attributes.map((ele, index)=>{
        let attr = {
            name:ele.name,
        }
        let option_Array = ele.options.map((ele) =>{
            return {
                name:ele
            }
        })
        attr["options"] = option_Array;
        return attr;
    })

    const headers = {
            Authorization: `Zoho-oauthtoken ${access_token}`
    };
    console.log("Group Item Object:", groupItem, null, 2);
    console.log("Group Item Payload:", JSON.stringify(groupItem, null, 2));
    let response = await fetch(`https://www.zohoapis.com/inventory/v1/itemgroups?organization_id=${orgID}` ,{

        headers: {
                ...headers,
                "Content-Type": "application/json"
        },
        method:"POST",
        body:JSON.stringify(groupItem)
    })
    response = await response.json();
    console.log("Creation Response: " , response);
    return response;

}


module.exports = {
    createInventoryItem,
    updateProductMeta,
    Create_Group_item,
    updateInventoryItem,
    update_Group_item,
    searchItemInventory,
    CreateGroupItem
};
