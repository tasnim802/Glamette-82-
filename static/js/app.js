


/* =====================================================
   1. DATABASE SETTINGS
===================================================== */

var DB_NAME = "GlametteProductDB";
var DB_STORE = "products";

var adminProducts = [];
var products = [];

var selectedCategory = "All";
var detailsQuantity = 1;
var selectedDetailsVariant = null;

var objectURLs = [];

var CART_KEY = "glametteCart";


/* =====================================================
   2. DEMO PRODUCTS
===================================================== */



var demoProducts = [];

var featuredProducts = [];
var newArrivals = [];


/* =====================================================
   3. COMMON HELPERS
===================================================== */

function escapeHTML(value) {

    return String(value ?? "").replace(/[&<>"']/g, function(char) {

        return {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        }[char];

    });

}


function formatPrice(price) {

    return "৳ " + Number(price || 0).toLocaleString("en-BD");

}


function getProductById(id) {

    return products.find(function(product) {

        return String(product.id) === String(id);

    });

}


function getProductDetailsURL(id) {

    return "/product/" + encodeURIComponent(id);

}


function getVariantByColor(product, color) {

    if (!product || !Array.isArray(product.variants)) {
        return null;
    }

    return product.variants.find(function(variant) {

        return String(variant.color) === String(color);

    }) || null;

}


function getTotalStock(product) {

    if (!product.variants || !product.variants.length) {
        return 0;
    }

    return product.variants.reduce(function(total, variant) {

        return total + (Number(variant.stock) || 0);

    }, 0);

}


/*
   Availability rules:

   In Stock:
   Stock must be greater than 0.

   Pre-order:
   Can be ordered even if stock is 0.

   Out of Stock:
   Cannot be ordered.
*/

function isPreOrderVariant(variant) {

    return String(variant.status).toLowerCase() === "pre-order";

}


function isReadyStockVariant(variant) {

    return String(variant.status).toLowerCase() === "in stock" &&
           Number(variant.stock) > 0;

}


function isOutOfStockVariant(variant) {

    return String(variant.status).toLowerCase() === "out of stock" ||
           (
               String(variant.status).toLowerCase() === "in stock" &&
               Number(variant.stock) <= 0
           );

}


function canOrderVariant(variant) {

    return isReadyStockVariant(variant) ||
           isPreOrderVariant(variant);

}


function getProductAvailability(product) {

    if (!product.variants || !product.variants.length) {

        return product.availability || "Pre-order";

    }

    var hasReadyStock = product.variants.some(function(variant) {

        return isReadyStockVariant(variant);

    });

    var hasPreOrder = product.variants.some(function(variant) {

        return isPreOrderVariant(variant);

    });

    if (hasReadyStock) {
        return "Ready Stock";
    }

    if (hasPreOrder) {
        return "Pre-order";
    }

    return "Out of Stock";

}


function getDefaultOrderableVariant(product) {

    if (!product || !product.variants) {
        return null;
    }

    return product.variants.find(function(variant) {

        return canOrderVariant(variant);

    }) || null;

}


/* =====================================================
   4. IMAGE HANDLING
===================================================== */

function getImageURL(image) {

    if (!image) return "";

    if (typeof image === "string") {
        return image;
    }

    if (image instanceof Blob) {

        var imageURL = URL.createObjectURL(image);

        objectURLs.push(imageURL);

        return imageURL;

    }

    return "";

}


function prepareAdminProduct(product) {

    var variants = (product.variants || []).map(function(variant) {

        return {

            color: variant.color || variant.name || "Default",

            stock: Number(variant.stock) || 0,

            status: variant.status || variant.availability || "In Stock",

            image: getImageURL(variant.image || variant.imageFile)

        };

    });


    var firstVariant = variants[0] || {};


    var preparedProduct = {

        id: product.id,

        name: product.name || "Unnamed Product",

        category: product.category || "Others",

        price: Number(product.price) || 0,

        description: product.description || "",

        variants: variants,

        image: firstVariant.image || "",

        availability: "Pre-order",

        label: String(product.category || "PRODUCT").toUpperCase(),

        isAdminProduct: true

    };


    preparedProduct.availability =
        getProductAvailability(preparedProduct);

    return preparedProduct;

}


/* =====================================================
   LOAD PRODUCTS FROM INDEXEDDB + SQLITE
===================================================== */

function loadAdminProducts() {

    return Promise.all([

        // Old products from IndexedDB
        new Promise(function(resolve) {

            if (!window.indexedDB) {
                resolve([]);
                return;
            }

            var request = indexedDB.open(DB_NAME);

            request.onerror = function() {
                resolve([]);
            };

            request.onsuccess = function(event) {

                var db = event.target.result;

                if (!db.objectStoreNames.contains(DB_STORE)) {
                    db.close();
                    resolve([]);
                    return;
                }

                var transaction = db.transaction(DB_STORE, "readonly");
                var store = transaction.objectStore(DB_STORE);
                var getRequest = store.getAll();

                getRequest.onsuccess = function() {
                    var savedProducts = getRequest.result || [];
                    db.close();
                    resolve(savedProducts.map(prepareAdminProduct));
                };

                getRequest.onerror = function() {
                    db.close();
                    resolve([]);
                };
            };
        }),

        // New products from SQLite
        fetch("/api/products")
            .then(function(response) {
                if (!response.ok) {
                    throw new Error("Could not load database products.");
                }
                return response.json();
            })
            .then(function(data) {
                return data.map(function(product) {

                    var variants = (product.variants || []).map(function(variant) {

                        var image = variant.image_path
                            ? "/static/" + variant.image_path
                            : "";

                        return {
                            id: variant.id,
                            color: variant.color_name || "Default",
                            stock: Number(variant.stock) || 0,
                            status: variant.availability === "in_stock"
                                ? "In Stock"
                                : variant.availability === "pre_order"
                                    ? "Pre-order"
                                    : "Out of Stock",
                            image: image
                        };
                    });

                    var prepared = {
                        id: "db-" + product.id,
                        databaseId: product.id,
                        name: product.name,
                        category: product.category,
                        description: product.description || "",
                        price: Number(product.price) || 0,
                        variants: variants,
                        image: variants.length ? variants[0].image : "",
                        availability: "Pre-order",
                        label: String(product.category || "PRODUCT").toUpperCase(),
                        isAdminProduct: true
                    };

                    prepared.availability = getProductAvailability(prepared);

                    return prepared;
                });
            })
            .catch(function(error) {
                console.error("SQLite products:", error);
                return [];
            })

    ]).then(function(results) {

        var oldProducts = results[0] || [];
        var databaseProducts = results[1] || [];

        adminProducts = oldProducts.concat(databaseProducts);

        return adminProducts;
    });
}


/* =====================================================
   6. COMBINE DEMO + ADMIN PRODUCTS
===================================================== */

function combineProducts() {

    products = demoProducts.concat(adminProducts);

}


/* =====================================================
   7. PRODUCT CARD
===================================================== */

function createProductCard(product) {

    var imageContent = product.image

        ? `<img src="${escapeHTML(product.image)}"
                alt="${escapeHTML(product.name)}"
                loading="lazy">`

        : `<div class="image-placeholder">
                <span>GLAMETTE</span>
                <small>${escapeHTML(product.label)}</small>
           </div>`;


    var stockText = product.isAdminProduct

        ? `<p class="product-stock">
                ${getTotalStock(product)} in stock
           </p>`

        : "";


    var isUnavailable = product.availability === "Out of Stock";

    var buttonText = isUnavailable
        ? "Out of Stock"
        : product.availability === "Pre-order"
            ? "Pre-order"
            : "Add to Cart";


    return `

        <div class="col-sm-6 col-md-3">

            <div class="product-card">

                <a href="${getProductDetailsURL(product.id)}"
                   class="product-image-link">

                    <div class="product-image">

                        ${imageContent}

                        <span class="product-tag">
                            ${escapeHTML(product.availability)}
                        </span>

                    </div>

                </a>

                <div class="product-info">

                    <p class="product-category">
                        ${escapeHTML(product.category)}
                    </p>

                    <h4>
                        <a href="${getProductDetailsURL(product.id)}">
                            ${escapeHTML(product.name)}
                        </a>
                    </h4>

                    <p class="product-price">
                        ${formatPrice(product.price)}
                    </p>

                    ${stockText}

                    <button class="add-cart-btn"
                            type="button"
                            ${isUnavailable ? "disabled" : ""}
                            onclick="addToCart('${String(product.id).replace(/'/g, "\\'")}')">

                        ${buttonText}

                    </button>

                </div>

            </div>

        </div>

    `;

}


/* =====================================================
   8. HOMEPAGE PRODUCTS
===================================================== */

function displayFeaturedProducts() {

    var container = document.getElementById("featuredProducts");

    if (!container) return;

    container.innerHTML = "";

    if (!Array.isArray(products) || products.length === 0) {
        container.innerHTML = `
            <p class="text-center">
                No featured products available.
            </p>
        `;
        return;
    }

    products.slice(0, 4).forEach(function(product) {
        container.innerHTML += createProductCard(product);
    });

}





/* =====================================================
   9. SHOP PAGE
===================================================== */



var featuredItems = [
    {
        name: "Phone Cover",
        price: 699,
        image: "/static/images/featured1 (2).jpg",
        productName: "Phone Cover"
    },
    {
        name: "Perfume",
        price: 4500,
        image: "/static/images/featured2 (2).jpg",
        productName: "Perfume"
    },
    {
        name: "Tulip Purse",
        price: 2300,
        image: "/static/images/featured3 (2).jpg",
        productName: "Tulip Purse"
    },
    {
        name: "Necklace",
        price: 250,
        image: "/static/images/featured4 (2).jpg",
        productName: "Necklace"
    }
];


function displayFeaturedProducts() {

    var container = document.getElementById("featuredProducts");

    if (!container) return;

    container.innerHTML = "";

    featuredItems.forEach(function(item) {

        var product = products.find(function(p) {
            return p.name.toLowerCase().trim() ===
                   item.productName.toLowerCase().trim();
        });

       if (!product) {
    console.warn("Product not found:", item.productName);
    return;
}

        var customProduct = Object.assign({}, product, {
            name: item.name,
            price: Number(item.price),
            image: item.image
        });

        container.innerHTML += createProductCard(customProduct);

    });

}
/*
var featuredItems = [
    {
       id:"db-1",
        image: "/static/images/featured1 (2).jpg"
    },
    {
        id: "db-2",
        image: "/static/images/featured2 (2).jpg"
    },
    {
        id: "db-3",
        image: "/static/images/featured3 (2).jpg"
    },
    {
        id: "db-4",
       
        image: "/static/images/featured4 (2).jpg"
    }
];


function displayFeaturedProducts() {

    var container = document.getElementById("featuredProducts");

    if (!container) return;

    container.innerHTML = "";

    featuredItems.forEach(function(item) {

        var product = getProductById(item.id);

        if (!product) return;

        var featuredProduct = Object.assign({}, product, {
            image: item.image
        });

        container.innerHTML += createProductCard(featuredProduct);

    });

}*/





    

function displayNewArrivals() {

    var container = document.getElementById("newArrivals");

    if (!container) return;

    var demoGallery = [
        {
            name: "Elegant Bracelets",
            image: "/static/images/braceletz.jpg.jpeg"
        },
        {
            name: "Cute Phone Covers",
            image: "/static/images/phonecover.jpg.jpeg"
        },
        {
            name: "Perfumes",
            image: "/static/images/perfume.jpg"
        },
        {
            name: "Classic Watches",
            image: "/static/images/watch.jpg.jpeg"
        }
    ];

    // Duplicate images for seamless infinite scrolling
    var galleryItems = demoGallery.concat(demoGallery);

    container.innerHTML = `
        <div class="arrival-slider">
            <div class="arrival-track">
                ${galleryItems.map(function(item) {
                    return `
                        <div class="arrival-slide">
                            <div class="arrival-card">
                                <img src="${item.image}" alt="${item.name}">
                                <div class="arrival-overlay">
                                    <h3>${item.name}</h3>
                                    <span>Discover Collection</span>
                                </div>
                            </div>
                        </div>
                    `;
                }).join("")}
            </div>
        </div>
    `;
}





/* =====================================================
   9. SHOP PAGE
===================================================== */

function displayAllProducts() {

    var container = document.getElementById("allProducts");

    if (!container) return;


    var searchInput = document.getElementById("productSearch");

    var availabilityFilter =
        document.getElementById("availabilityFilter");


    var searchText = searchInput
        ? searchInput.value.toLowerCase().trim()
        : "";


    var availabilityValue = availabilityFilter
        ? availabilityFilter.value
        : "All";


    var filteredProducts = products.filter(function(product) {

        var categoryMatch =

            selectedCategory === "All" ||

            product.category === selectedCategory;


        var searchMatch =

            String(product.name).toLowerCase().includes(searchText) ||

            String(product.category).toLowerCase().includes(searchText);


        var availabilityMatch =

            availabilityValue === "All" ||

            product.availability === availabilityValue;


        return categoryMatch && searchMatch && availabilityMatch;

    });


    container.innerHTML = "";


    if (filteredProducts.length === 0) {

        container.innerHTML = `

            <div class="col-xs-12 text-center">

                <h3>No Products Found</h3>

                <p>Try another category or search keyword.</p>

            </div>

        `;

    } else {

        filteredProducts.forEach(function(product) {

            container.innerHTML += createProductCard(product);

        });

    }


    var resultCount = document.getElementById("productResultCount");

    if (resultCount) {

        resultCount.textContent =
            filteredProducts.length + " products found";

    }

}


function setupShopPage() {

    var filterContainer = document.getElementById("categoryFilters");

    if (!filterContainer) return;


    var searchInput = document.getElementById("productSearch");

    var availabilityFilter =
        document.getElementById("availabilityFilter");


    filterContainer.addEventListener("click", function(event) {

        var button = event.target.closest(".filter-btn");

        if (!button) return;


        document.querySelectorAll(".filter-btn").forEach(function(btn) {

            btn.classList.remove("active");

        });


        button.classList.add("active");

        selectedCategory = button.dataset.category;

        displayAllProducts();

    });


    if (searchInput) {

        searchInput.addEventListener("input", displayAllProducts);

    }


    if (availabilityFilter) {

        availabilityFilter.addEventListener("change", displayAllProducts);

    }


    var params = new URLSearchParams(window.location.search);

    var requestedCategory = params.get("category");


    if (requestedCategory) {

        var matchingButton = Array.from(

            document.querySelectorAll(".filter-btn")

        ).find(function(button) {

            return button.dataset.category.toLowerCase() ===
                requestedCategory.toLowerCase();

        });


        if (matchingButton) {

            matchingButton.click();

            return;

        }

    }


    displayAllProducts();

}


/* =====================================================
   10. CART STORAGE
===================================================== */

function getCart() {

    try {

        var cart = JSON.parse(localStorage.getItem(CART_KEY));

        return Array.isArray(cart) ? cart : [];

    } catch (error) {

        return [];

    }

}


function saveCart(cart) {

    localStorage.setItem(CART_KEY, JSON.stringify(cart));

    updateCartCount();

}


/* =====================================================
   11. ADD TO CART
===================================================== */

function addToCart(productId, selectedColor) {

    var product = getProductById(productId);

    if (!product) {

        alert("Product not found.");

        return;

    }


    var variant = null;


    if (product.isAdminProduct) {

        if (!product.variants.length) {

            alert("No color variant is available.");

            return;

        }


        variant = selectedColor

            ? getVariantByColor(product, selectedColor)

            : getDefaultOrderableVariant(product);


        if (!variant) {

            alert("No orderable color is currently available.");

            return;

        }


        if (!canOrderVariant(variant)) {

            alert("Sorry! This color is currently out of stock.");

            return;

        }

    }


    var color = variant ? variant.color : "";

    var orderType = variant
        ? variant.status
        : product.availability;


    var cart = getCart();


    var existingProduct = cart.find(function(item) {

        return String(item.id) === String(productId) &&
               String(item.color || "") === String(color);

    });


    if (existingProduct) {

        if (variant && isReadyStockVariant(variant) &&
            existingProduct.quantity + 1 > Number(variant.stock)) {

            alert("Only " + variant.stock + " item(s) available in this color.");

            return;

        }

        existingProduct.quantity += 1;

        existingProduct.orderType = orderType;
        existingProduct.variant_id = variant ? variant.id : null;

    } else {

        cart.push({

            id: product.id,
            variant_id: variant ? variant.id : null,

            name: product.name,

            price: product.price,

            image: product.isAdminProduct
                ? ""
                : product.image,

            category: product.category,

            availability: orderType,

            orderType: orderType,

            color: color,

            quantity: 1

        });

    }


    saveCart(cart);

    alert(
        product.name +
        (color ? " (" + color + ")" : "") +
        " added to your cart as " +
        orderType + "!"
    );

}


/* =====================================================
   12. CART COUNT
===================================================== */

function updateCartCount() {

    var cart = getCart();

    var totalItems = 0;

    cart.forEach(function(item) {

        totalItems += Number(item.quantity) || 0;

    });


    document.querySelectorAll(".cart-count").forEach(function(element) {

        element.textContent = totalItems;

    });

}


/* =====================================================
   13. CART DISPLAY
===================================================== */

function displayCart() {

    var container = document.getElementById("cartItems");

    if (!container) return;


    var cart = getCart();

    container.innerHTML = "";


    var checkoutButton = document.getElementById("checkoutButton");


    if (cart.length === 0) {

        container.innerHTML = `

            <div class="empty-cart">

                <h3>Your Cart is Empty</h3>

                <p>Explore our collection and find something lovely.</p>

                <a href="/products" class="main-btn">
                    Start Shopping
                </a>

            </div>

        `;


        if (checkoutButton) {

            checkoutButton.style.display = "none";

        }

    } else {

        if (checkoutButton) {

            checkoutButton.style.display = "block";

        }


        cart.forEach(function(item) {

            var product = getProductById(item.id);

            var variant = product && product.isAdminProduct

                ? getVariantByColor(product, item.color)

                : null;


            var image = variant

                ? variant.image

                : (product ? product.image : item.image);


            var imageContent = image

                ? `<img src="${escapeHTML(image)}"
                        alt="${escapeHTML(item.name)}">`

                : `<div class="cart-placeholder">GLAMETTE</div>`;


            var colorText = item.color

                ? `<p>Color: ${escapeHTML(item.color)}</p>`

                : "";


            var orderType = item.orderType ||
                            item.availability ||
                            "Pre-order";


            var orderLabel = `

                <p class="cart-order-type">

                    Order Type:
                    <strong>${escapeHTML(orderType)}</strong>

                </p>

            `;


            var encodedColor = encodeURIComponent(item.color || "");


            container.innerHTML += `

                <div class="cart-item">

                    ${imageContent}

                    <div class="cart-product-details">

                        <h4>${escapeHTML(item.name)}</h4>

                        ${colorText}

                        ${orderLabel}

                        <p>${formatPrice(item.price)}</p>

                        <div class="quantity-control">

                            <button type="button"
                                onclick="changeQuantity('${item.id}', -1, '${encodedColor}')">
                                −
                            </button>

                            <span>${Number(item.quantity)}</span>

                            <button type="button"
                                onclick="changeQuantity('${item.id}', 1, '${encodedColor}')">
                                +
                            </button>

                        </div>

                        <button type="button"
                            class="remove-btn"
                            onclick="removeFromCart('${item.id}', '${encodedColor}')">

                            Remove Item

                        </button>

                    </div>

                </div>

            `;

        });

    }


    calculateCartTotal();

    updateCartCount();

}


/* =====================================================
   14. CHANGE CART QUANTITY
===================================================== */

function changeQuantity(productId, change, encodedColor) {

    var color = encodedColor
        ? decodeURIComponent(encodedColor)
        : "";


    var cart = getCart();


    var item = cart.find(function(product) {

        return String(product.id) === String(productId) &&
               String(product.color || "") === color;

    });
        if (!item) return;


    var product = getProductById(productId);

    var variant = product && product.isAdminProduct

        ? getVariantByColor(product, color)

        : null;


    if (change > 0 && variant) {

        if (!canOrderVariant(variant)) {

            alert("This color is currently unavailable.");

            return;

        }


        if (isReadyStockVariant(variant) &&
            item.quantity >= Number(variant.stock)) {

            alert("You cannot add more than the available stock.");

            return;

        }

        // Pre-order has no stock-based quantity restriction.

    }


    item.quantity += change;


    if (item.quantity <= 0) {

        cart = cart.filter(function(product) {

            return !(String(product.id) === String(productId) &&
                     String(product.color || "") === color);

        });

    }


    saveCart(cart);

    displayCart();

}


/* =====================================================
   15. REMOVE CART ITEM
===================================================== */

function removeFromCart(productId, encodedColor) {

    var color = encodedColor
        ? decodeURIComponent(encodedColor)
        : "";


    var cart = getCart();


    cart = cart.filter(function(item) {

        return !(String(item.id) === String(productId) &&
                 String(item.color || "") === color);

    });


    saveCart(cart);

    displayCart();

}


/* =====================================================
   16. CART TOTAL
===================================================== */

function calculateCartTotal() {

    var cart = getCart();

    var total = 0;

    var count = 0;


    cart.forEach(function(item) {

        total += Number(item.price) * Number(item.quantity);

        count += Number(item.quantity);

    });


    var subtotalElement = document.getElementById("cartSubtotal");

    var totalElement = document.getElementById("cartTotal");

    var itemElement = document.getElementById("totalItems");


    if (subtotalElement) {

        subtotalElement.textContent = formatPrice(total);

    }

    if (totalElement) {

        totalElement.textContent = formatPrice(total);

    }

    if (itemElement) {

        itemElement.textContent = count;

    }

}


/* =====================================================
   17. PRODUCT DETAILS PAGE
===================================================== */

function loadProductDetails() {

    var imageArea = document.getElementById("detailsImage");

    if (!imageArea) return;


    var pathParts = window.location.pathname.split("/");

    var productId = pathParts[pathParts.length - 1];


    var product = getProductById(productId);


    if (!product) {

        imageArea.textContent = "Product Not Found";

        document.getElementById("detailsName").textContent =
            "Product Not Found";

        return;

    }


    document.getElementById("detailsName").textContent = product.name;

    document.getElementById("detailsCategory").textContent =
        product.category;

    document.getElementById("detailsPrice").textContent =
        formatPrice(product.price);

    document.getElementById("detailsAvailability").textContent =
        product.availability;

    document.getElementById("detailsDescription").textContent =
        product.description;


    if (product.isAdminProduct && product.variants.length) {

        selectedDetailsVariant = getDefaultOrderableVariant(product);

        if (!selectedDetailsVariant) {

            selectedDetailsVariant = product.variants[0];

        }

        displaySelectedVariant(product);

        displayVariantOptions(product);

    } else {

        selectedDetailsVariant = null;

        if (product.image) {

            imageArea.innerHTML = `

                <img src="${escapeHTML(product.image)}"
                     alt="${escapeHTML(product.name)}">

            `;

        } else {

            imageArea.innerHTML = `
                <span>${escapeHTML(product.label)}</span>
            `;

        }

    }


    detailsQuantity = 1;

    var quantityElement = document.getElementById("detailsQuantity");

    if (quantityElement) {

        quantityElement.textContent = 1;

    }

}


/* =====================================================
   18. DISPLAY COLOR OPTIONS
===================================================== */

function displayVariantOptions(product) {

    var description = document.getElementById("detailsDescription");

    if (!description) return;


    var oldOptions = document.getElementById("detailsVariantOptions");

    if (oldOptions) {

        oldOptions.remove();

    }


    var wrapper = document.createElement("div");

    wrapper.id = "detailsVariantOptions";

    wrapper.style.marginTop = "20px";


    var html = `

        <p><strong>Available Colors:</strong></p>

        <div class="variant-options"
             style="display:flex;flex-wrap:wrap;gap:10px;margin-bottom:15px;">

    `;


    product.variants.forEach(function(variant, index) {

        var disabled = !canOrderVariant(variant);

        var isSelected = selectedDetailsVariant === variant;

        var buttonText = variant.color;

        if (isPreOrderVariant(variant)) {

            buttonText += " (Pre-order)";

        } else if (isOutOfStockVariant(variant)) {

            buttonText += " (Out of Stock)";

        }


        html += `

            <button type="button"
                class="variant-color-btn"
                data-variant-index="${index}"
                ${disabled ? "disabled" : ""}

                style="
                    padding:9px 16px;
                    border:1px solid #B9A18C;
                    border-radius:7px;
                    background:${isSelected ? "#49382F" : "#FFFCF8"};
                    color:${isSelected ? "#FFFFFF" : "#49382F"};
                    opacity:${disabled ? "0.5" : "1"};
                    cursor:${disabled ? "not-allowed" : "pointer"};
                ">

                ${escapeHTML(buttonText)}

            </button>

        `;

    });


    html += `</div>

        <p id="detailsVariantStock"></p>

    `;


    wrapper.innerHTML = html;

    description.insertAdjacentElement("afterend", wrapper);


    wrapper.querySelectorAll(".variant-color-btn").forEach(function(button) {

        button.addEventListener("click", function() {

            var index = Number(button.dataset.variantIndex);

            selectedDetailsVariant = product.variants[index];

            detailsQuantity = 1;

            var quantityElement =
                document.getElementById("detailsQuantity");

            if (quantityElement) {

                quantityElement.textContent = 1;

            }


            wrapper.querySelectorAll(".variant-color-btn").forEach(function(btn) {

                btn.style.background = "#FFFCF8";

                btn.style.color = "#49382F";

            });


            button.style.background = "#49382F";

            button.style.color = "#FFFFFF";


            displaySelectedVariant(product);

        });

    });

}


/* =====================================================
   19. DISPLAY SELECTED VARIANT
===================================================== */

function displaySelectedVariant(product) {

    if (!selectedDetailsVariant) return;


    var imageArea = document.getElementById("detailsImage");

    var stockElement =
        document.getElementById("detailsVariantStock");


    if (selectedDetailsVariant.image) {

        imageArea.innerHTML = `

            <img src="${escapeHTML(selectedDetailsVariant.image)}"
                 alt="${escapeHTML(product.name)} - ${escapeHTML(selectedDetailsVariant.color)}">

        `;

    } else {

        imageArea.innerHTML = `

            <span>${escapeHTML(selectedDetailsVariant.color)}</span>

        `;

    }


    if (stockElement) {

        if (isPreOrderVariant(selectedDetailsVariant)) {

            stockElement.textContent =
                "Selected Color: " +
                selectedDetailsVariant.color +
                " | Available for Pre-order";

        } else if (isReadyStockVariant(selectedDetailsVariant)) {

            stockElement.textContent =
                "Selected Color: " +
                selectedDetailsVariant.color +
                " | Available Stock: " +
                selectedDetailsVariant.stock;

        } else {

            stockElement.textContent =
                "Selected Color: " +
                selectedDetailsVariant.color +
                " | Out of Stock";

        }

    }


    var availability =
        document.getElementById("detailsAvailability");

    if (availability) {

        availability.textContent = selectedDetailsVariant.status;

    }


    var addButton = document.querySelector(
        'button[onclick="addDetailsToCart()"]'
    );

    if (addButton) {

        if (canOrderVariant(selectedDetailsVariant)) {

            addButton.disabled = false;

            addButton.textContent =
                isPreOrderVariant(selectedDetailsVariant)
                    ? "Pre-order"
                    : "Add to Cart";

        } else {

            addButton.disabled = true;

            addButton.textContent = "Out of Stock";

        }

    }

}


/* =====================================================
   15. REMOVE CART ITEM
===================================================== */

function removeFromCart(productId, encodedColor) {

    var color = encodedColor
        ? decodeURIComponent(encodedColor)
        : "";

    var cart = getCart();

    cart = cart.filter(function(item) {

        return !(
            String(item.id) === String(productId) &&
            String(item.color || "") === color
        );

    });

    saveCart(cart);

    displayCart();

}


/* =====================================================
   20. PRODUCT DETAILS QUANTITY
===================================================== */

function updateDetailsQuantity(change) {

    var newQuantity = Number(detailsQuantity) + Number(change);

    if (newQuantity < 1) {
        return;
    }

    if (selectedDetailsVariant) {

        if (!canOrderVariant(selectedDetailsVariant)) {
            alert("This color is currently out of stock.");
            return;
        }

        if (
            isReadyStockVariant(selectedDetailsVariant) &&
            newQuantity > Number(selectedDetailsVariant.stock)
        ) {
            alert(
                "Only " +
                selectedDetailsVariant.stock +
                " item(s) available in this color."
            );
            return;
        }

    }

    detailsQuantity = newQuantity;

    var quantityElement = document.getElementById("detailsQuantity");

    if (quantityElement) {
        quantityElement.textContent = detailsQuantity;
    }

}


/* =====================================================
   21. PRODUCT DETAILS ADD TO CART
===================================================== */

function addDetailsToCart() {

    var pathParts = window.location.pathname.split("/");
    var productId = pathParts[pathParts.length - 1];

    var product = getProductById(productId);

    if (!product) {
        alert("Product not found.");
        return false;
    }

    var quantity = Number(detailsQuantity);

    if (!Number.isInteger(quantity) || quantity < 1) {
        alert("Please select a valid quantity.");
        return false;
    }


    /* =====================================
       ADMIN PRODUCTS
    ===================================== */

    if (product.isAdminProduct) {

        if (!selectedDetailsVariant) {
            alert("Please select a color.");
            return false;
        }

        var variant = selectedDetailsVariant;

        if (!canOrderVariant(variant)) {
            alert("Sorry! This color is currently out of stock.");
            return false;
        }

        if (
            isReadyStockVariant(variant) &&
            quantity > Number(variant.stock)
        ) {
            alert("Not enough stock available.");
            return false;
        }

        var variantId = variant.id;

        if (
            variantId === undefined ||
            variantId === null ||
            variantId === ""
        ) {
            alert("Variant ID is missing. Please reload the page.");
            console.error("Variant data:", variant);
            return false;
        }

        var color = variant.color;
        var orderType = variant.status;

        var cart = getCart();

        var existingProduct = cart.find(function(item) {

            return String(item.id) === String(productId) &&
                   String(item.color || "") === String(color);

        });


        if (existingProduct) {

            var updatedQuantity =
                Number(existingProduct.quantity) + quantity;

            if (
                isReadyStockVariant(variant) &&
                updatedQuantity > Number(variant.stock)
            ) {
                alert(
                    "Only " +
                    variant.stock +
                    " item(s) available in this color."
                );
                return false;
            }

            existingProduct.quantity = updatedQuantity;
            existingProduct.variant_id = variantId;
            existingProduct.orderType = orderType;
            existingProduct.availability = orderType;

        } else {

            cart.push({

                id: product.id,
                variant_id: variantId,

                name: product.name,
                price: product.price,
                image: "",

                category: product.category,

                availability: orderType,
                orderType: orderType,

                color: color,
                quantity: quantity

            });

        }

        saveCart(cart);

        alert(
            product.name +
            " (" + color + ") added as " +
            orderType + "!"
        );

        return true;

    }


    /* =====================================
       DEMO / OLD PRODUCTS
    ===================================== */

    var oldCart = getCart();

    var oldItem = oldCart.find(function(item) {

        return String(item.id) === String(productId) &&
               !item.color;

    });


    if (oldItem) {

        oldItem.quantity =
            Number(oldItem.quantity) + quantity;

    } else {

        oldCart.push({

            id: product.id,
            variant_id: null,

            name: product.name,
            price: product.price,
            image: product.image,

            category: product.category,

            availability: product.availability,
            orderType: product.availability,

            color: "",
            quantity: quantity

        });

    }


    saveCart(oldCart);

    alert(product.name + " added to your cart!");

    return true;

}


/* =====================================================
   22. BUY NOW
===================================================== */

function buyNow() {

    var added = addDetailsToCart();

    if (added) {
        window.location.href = "/cart";
    }

}


/* =====================================================
   23. UPDATE CART QUANTITY
===================================================== */

function updateCartQuantity(productId, encodedColor, change) {

    var color = encodedColor
        ? decodeURIComponent(encodedColor)
        : "";

    var cart = getCart();

    var item = cart.find(function(cartItem) {

        return String(cartItem.id) === String(productId) &&
               String(cartItem.color || "") === color;

    });

    if (!item) {
        return;
    }

    var product = getProductById(productId);

    var variant = product && product.isAdminProduct
        ? getVariantByColor(product, color)
        : null;


    /* =====================================
       CHECK ADMIN PRODUCT STOCK
    ===================================== */

    if (change > 0 && variant) {

        if (!canOrderVariant(variant)) {
            alert("This color is currently unavailable.");
            return;
        }

        if (
            isReadyStockVariant(variant) &&
            Number(item.quantity) + Number(change) >
            Number(variant.stock)
        ) {
            alert("You cannot add more than the available stock.");
            return;
        }

    }


    /* =====================================
       UPDATE QUANTITY
    ===================================== */

    item.quantity = Number(item.quantity) + Number(change);


    /* =====================================
       REMOVE ITEM IF QUANTITY IS ZERO
    ===================================== */

    if (item.quantity <= 0) {

        cart = cart.filter(function(cartItem) {

            return !(
                String(cartItem.id) === String(productId) &&
                String(cartItem.color || "") === color
            );

        });

    }


    saveCart(cart);

    displayCart();

}


/* =====================================================
   24. INITIALIZE GLAMETTE PRODUCTS & CART
===================================================== */

document.addEventListener("DOMContentLoaded", async function() {

    try {

        await loadAdminProducts();

        combineProducts();


        // SHOP PAGE
        setupShopPage();
        displayAllProducts();
        displayFeaturedProducts();
        displayNewArrivals();


        // CART PAGE
        if (document.getElementById("cartItems")) {
            displayCart();
        }

    } catch (error) {

        console.error("Glamette initialization error:", error);

    }

});



/* =====================================================
   16. CART TOTAL
===================================================== */

function calculateCartTotal() {

    var cart = getCart();

    var total = 0;

    var count = 0;


    cart.forEach(function(item) {

        total += Number(item.price) * Number(item.quantity);

        count += Number(item.quantity);

    });


    var subtotalElement = document.getElementById("cartSubtotal");

    var totalElement = document.getElementById("cartTotal");

    var itemElement = document.getElementById("totalItems");


    if (subtotalElement) {

        subtotalElement.textContent = formatPrice(total);

    }

    if (totalElement) {

        totalElement.textContent = formatPrice(total);

    }

    if (itemElement) {

        itemElement.textContent = count;

    }

}


/* =====================================================
   17. PRODUCT DETAILS PAGE
===================================================== */

function loadProductDetails() {

    var imageArea = document.getElementById("detailsImage");

    if (!imageArea) return;


    var pathParts = window.location.pathname.split("/");

    var productId = pathParts[pathParts.length - 1];


    var product = getProductById(productId);


    if (!product) {

        imageArea.textContent = "Product Not Found";

        document.getElementById("detailsName").textContent =
            "Product Not Found";

        return;

    }


    document.getElementById("detailsName").textContent = product.name;

    document.getElementById("detailsCategory").textContent =
        product.category;

    document.getElementById("detailsPrice").textContent =
        formatPrice(product.price);

    document.getElementById("detailsAvailability").textContent =
        product.availability;

    document.getElementById("detailsDescription").textContent =
        product.description;


    if (product.isAdminProduct && product.variants.length) {

        selectedDetailsVariant = getDefaultOrderableVariant(product);

        if (!selectedDetailsVariant) {

            selectedDetailsVariant = product.variants[0];

        }

        displaySelectedVariant(product);

        displayVariantOptions(product);

    } else {

        selectedDetailsVariant = null;

        if (product.image) {

            imageArea.innerHTML = `

                <img src="${escapeHTML(product.image)}"
                     alt="${escapeHTML(product.name)}">

            `;

        } else {

            imageArea.innerHTML = `
                <span>${escapeHTML(product.label)}</span>
            `;

        }

    }


    detailsQuantity = 1;

    var quantityElement = document.getElementById("detailsQuantity");

    if (quantityElement) {

        quantityElement.textContent = 1;

    }

}


/* =====================================================
   18. DISPLAY COLOR OPTIONS
===================================================== */

function displayVariantOptions(product) {

    var description = document.getElementById("detailsDescription");

    if (!description) return;


    var oldOptions = document.getElementById("detailsVariantOptions");

    if (oldOptions) {

        oldOptions.remove();

    }


    var wrapper = document.createElement("div");

    wrapper.id = "detailsVariantOptions";

    wrapper.style.marginTop = "20px";


    var html = `

        <p><strong>Available Colors:</strong></p>

        <div class="variant-options"
             style="display:flex;flex-wrap:wrap;gap:10px;margin-bottom:15px;">

    `;


    product.variants.forEach(function(variant, index) {

        var disabled = !canOrderVariant(variant);

        var isSelected = selectedDetailsVariant === variant;

        var buttonText = variant.color;

        if (isPreOrderVariant(variant)) {

            buttonText += " (Pre-order)";

        } else if (isOutOfStockVariant(variant)) {

            buttonText += " (Out of Stock)";

        }


        html += `

            <button type="button"
                class="variant-color-btn"
                data-variant-index="${index}"
                ${disabled ? "disabled" : ""}

                style="
                    padding:9px 16px;
                    border:1px solid #B9A18C;
                    border-radius:7px;
                    background:${isSelected ? "#49382F" : "#FFFCF8"};
                    color:${isSelected ? "#FFFFFF" : "#49382F"};
                    opacity:${disabled ? "0.5" : "1"};
                    cursor:${disabled ? "not-allowed" : "pointer"};
                ">

                ${escapeHTML(buttonText)}

            </button>

        `;

    });


    html += `</div>

        <p id="detailsVariantStock"></p>

    `;


    wrapper.innerHTML = html;

    description.insertAdjacentElement("afterend", wrapper);


    wrapper.querySelectorAll(".variant-color-btn").forEach(function(button) {

        button.addEventListener("click", function() {

            var index = Number(button.dataset.variantIndex);

            selectedDetailsVariant = product.variants[index];

            detailsQuantity = 1;

            var quantityElement =
                document.getElementById("detailsQuantity");

            if (quantityElement) {

                quantityElement.textContent = 1;

            }


            wrapper.querySelectorAll(".variant-color-btn").forEach(function(btn) {

                btn.style.background = "#FFFCF8";

                btn.style.color = "#49382F";

            });


            button.style.background = "#49382F";

            button.style.color = "#FFFFFF";


            displaySelectedVariant(product);

        });

    });

}


/* =====================================================
   19. DISPLAY SELECTED VARIANT
===================================================== */

function displaySelectedVariant(product) {

    if (!selectedDetailsVariant) return;


    var imageArea = document.getElementById("detailsImage");

    var stockElement =
        document.getElementById("detailsVariantStock");


    if (selectedDetailsVariant.image) {

        imageArea.innerHTML = `

            <img src="${escapeHTML(selectedDetailsVariant.image)}"
                 alt="${escapeHTML(product.name)} - ${escapeHTML(selectedDetailsVariant.color)}">

        `;

    } else {

        imageArea.innerHTML = `

            <span>${escapeHTML(selectedDetailsVariant.color)}</span>

        `;

    }


    if (stockElement) {

        if (isPreOrderVariant(selectedDetailsVariant)) {

            stockElement.textContent =
                "Selected Color: " +
                selectedDetailsVariant.color +
                " | Available for Pre-order";

        } else if (isReadyStockVariant(selectedDetailsVariant)) {

            stockElement.textContent =
                "Selected Color: " +
                selectedDetailsVariant.color +
                " | Available Stock: " +
                selectedDetailsVariant.stock;

        } else {

            stockElement.textContent =
                "Selected Color: " +
                selectedDetailsVariant.color +
                " | Out of Stock";

        }

    }


    var availability =
        document.getElementById("detailsAvailability");

    if (availability) {

        availability.textContent = selectedDetailsVariant.status;

    }


    var addButton = document.querySelector(
        'button[onclick="addDetailsToCart()"]'
    );

    if (addButton) {

        if (canOrderVariant(selectedDetailsVariant)) {

            addButton.disabled = false;

            addButton.textContent =
                isPreOrderVariant(selectedDetailsVariant)
                    ? "Pre-order"
                    : "Add to Cart";

        } else {

            addButton.disabled = true;

            addButton.textContent = "Out of Stock";

        }

    }

}


/* =====================================================
   20. PRODUCT DETAILS QUANTITY
===================================================== */

function updateDetailsQuantity(change) {

    var newQuantity = detailsQuantity + change;


    if (newQuantity < 1) {

        return;

    }


    if (selectedDetailsVariant) {

        if (!canOrderVariant(selectedDetailsVariant)) {

            alert("This color is currently out of stock.");

            return;

        }


        if (isReadyStockVariant(selectedDetailsVariant) &&
            newQuantity > Number(selectedDetailsVariant.stock)) {

            alert(
                "Only " +
                selectedDetailsVariant.stock +
                " item(s) available in this color."
            );

            return;

        }

        // Pre-order quantity is not restricted by current stock.

    }


    detailsQuantity = newQuantity;


    var quantityElement =
        document.getElementById("detailsQuantity");

    if (quantityElement) {

        quantityElement.textContent = detailsQuantity;

    }

}

/* =====================================================
   21. PRODUCT DETAILS ADD TO CART
===================================================== */

function addDetailsToCart() {

    var pathParts = window.location.pathname.split("/");
    var productId = pathParts[pathParts.length - 1];

    var product = getProductById(productId);

    if (!product) {
        alert("Product not found.");
        return false;
    }

    var quantity = Number(detailsQuantity);

    if (!Number.isInteger(quantity) || quantity < 1) {
        alert("Please select a valid quantity.");
        return false;
    }


    /* =====================================
       ADMIN PRODUCTS
    ===================================== */

    if (product.isAdminProduct) {

        if (!selectedDetailsVariant) {
            alert("Please select a color.");
            return false;
        }

        var variant = selectedDetailsVariant;

        if (!canOrderVariant(variant)) {
            alert("Sorry! This color is currently out of stock.");
            return false;
        }

        if (
            isReadyStockVariant(variant) &&
            quantity > Number(variant.stock)
        ) {
            alert("Not enough stock available.");
            return false;
        }

        var variantId = variant.id;

        if (
            variantId === undefined ||
            variantId === null ||
            variantId === ""
        ) {
            alert("Variant ID is missing.");
            console.error("Selected variant:", variant);
            return false;
        }

        var color = variant.color;
        var orderType = variant.status;

        var cart = getCart();

        var existingProduct = cart.find(function(item) {

            return String(item.id) === String(productId) &&
                   String(item.color || "") === String(color);

        });


        if (existingProduct) {

            var updatedQuantity =
                Number(existingProduct.quantity) + quantity;

            if (
                isReadyStockVariant(variant) &&
                updatedQuantity > Number(variant.stock)
            ) {
                alert("Not enough stock available.");
                return false;
            }

            existingProduct.quantity = updatedQuantity;
            existingProduct.variant_id = variantId;
            existingProduct.orderType = orderType;
            existingProduct.availability = orderType;

        } else {

            cart.push({

                id: product.id,
                variant_id: variantId,

                name: product.name,
                price: product.price,
                image: "",

                category: product.category,

                availability: orderType,
                orderType: orderType,

                color: color,
                quantity: quantity

            });

        }


        saveCart(cart);

        alert(
            product.name +
            " (" + color + ") added as " +
            orderType + "!"
        );

        return true;

    }


    /* =====================================
       DEMO / OLD PRODUCTS
    ===================================== */

    var oldCart = getCart();

    var oldItem = oldCart.find(function(item) {

        return String(item.id) === String(productId) &&
               !item.color;

    });


    if (oldItem) {

        oldItem.quantity =
            Number(oldItem.quantity) + quantity;

    } else {

        oldCart.push({

            id: product.id,
            variant_id: null,

            name: product.name,
            price: product.price,
            image: product.image,

            category: product.category,

            availability: product.availability,
            orderType: product.availability,

            color: "",
            quantity: quantity

        });

    }


    saveCart(oldCart);

    alert(product.name + " added to your cart!");

    return true;

}



/* =====================================================
   22. BUY NOW
===================================================== */

function buyNow() {

    addDetailsToCart();

    window.location.href = "/cart";

}


/* =====================================================
   23. CHECKOUT PAGE
===================================================== */


/* =====================================================
   INITIALIZE GLAMETTE PRODUCTS & CART
===================================================== */

document.addEventListener("DOMContentLoaded", async function() {

    try {

        await loadAdminProducts();

        combineProducts();

        // SHOP PAGE
        setupShopPage();
        displayAllProducts();
        displayFeaturedProducts();
        displayNewArrivals();

        // CART PAGE
        if (document.getElementById("cartItems")) {
            displayCart();
        }

    } catch (error) {

        console.error("Glamette initialization error:", error);

    }

});