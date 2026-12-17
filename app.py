
import os
import json
from functools import wraps
from unittest import result
from Backend.products import get_product_by_id

from Backend.orders import (
    create_order,
    get_customer_orders,
    get_all_orders,
    update_order_status,
    get_order_details
)
from flask import (
    Flask,
    jsonify,
    render_template,
    request,
    redirect,
    url_for,
    flash,
    session
)


import uuid
from werkzeug.utils import secure_filename

from Backend.products import (
    add_product,
    get_all_products,
    update_product,
    delete_product
)
# =====================================
# BACKEND IMPORTS
# =====================================

from Backend.db import get_db_connection, init_db

from Backend.auth import (
    register_user,
    authenticate_user
)

from Backend.admin import (
    get_admin_dashboard_stats,
    get_recent_orders
)


# =====================================
# FLASK CONFIGURATION
# =====================================

app = Flask(__name__)

app.secret_key = os.getenv(
    "FLASK_SECRET_KEY",
    "change-this-secret-key"
)


# =====================================
# LOGIN PROTECTION
# =====================================

def login_required(view):

    @wraps(view)
    def wrapped_view(*args, **kwargs):

        if "user_id" not in session:
            flash("Please login first.", "warning")
            return redirect(url_for("login"))

        return view(*args, **kwargs)

    return wrapped_view


# =====================================
# ADMIN PROTECTION
# =====================================

def admin_required(view):

    @wraps(view)
    def wrapped_view(*args, **kwargs):

        if "user_id" not in session:
            flash("Please login first.", "warning")
            return redirect(url_for("login"))

        if session.get("user_role") != "admin":
            flash("Admin access required.", "danger")
            return redirect(url_for("customer_dashboard"))

        return view(*args, **kwargs)

    return wrapped_view


# =====================================
# HOME PAGE
# =====================================

@app.route("/")
def home():

    return render_template("index.html")



# =====================================
# PRODUCTS PAGE
# =====================================
@app.route("/products")
def products():

    all_products = get_all_products()

    return render_template(
        "products.html",
        products=all_products
    )
    
    from flask import jsonify

@app.route("/api/products")
def api_products():

    products = get_all_products()

    return jsonify(products)
  
# =====================================
# PRODUCT DETAILS
# =====================================

@app.route("/product/<int:product_id>")
def product_details(product_id):

    return render_template("product_details.html")


# =====================================
# CART PAGE
# =====================================

@app.route("/cart")
def cart():

    return render_template("cart.html")


# =====================================
# CHECKOUT PAGE
# =====================================

    @app.route("/checkout", methods=["GET", "POST"])
    def checkout():

          print("CHECKOUT SESSION:", dict(session))
    print("CHECKOUT REQUEST METHOD:", request.method)

    if not session.get("user_id") or session.get("user_role") != "customer":

        session["after_login_redirect"] = "checkout"

        flash(
            "Please login to your customer account before checkout.",
            "warning"
        )

        return redirect(url_for("login"))
    
    
    
    
    @app.route("/checkout", methods=["GET", "POST"])
    def checkout():

    # CUSTOMER LOGIN REQUIRED
         if not session.get("user_id") or session.get("user_role") != "customer":

                     session["after_login_redirect"] = "checkout"

        flash(
            "Please login to your customer account before checkout.",
            "warning"
        )

        return redirect(url_for("login"))

    

    if request.method == "POST":

        name = request.form.get("name", "").strip()
        phone = request.form.get("phone", "").strip()
        address = request.form.get("address", "").strip()
        city = request.form.get("city", "").strip()
        cart_data = request.form.get("cart_data", "")

        payment_method = request.form.get(
            "payment_method",
            "Cash on Delivery"
        )

        transaction_id = request.form.get(
            "transaction_id", ""
        ).strip() or None

        # VALIDATE CUSTOMER INFORMATION
        if not all([name, phone, address, city]):
            flash(
                "Please fill in all required fields.",
                "danger"
            )
            return redirect(url_for("checkout"))

        # VALIDATE CART
        if not cart_data:
            flash("Your cart is empty!", "warning")
            return redirect(url_for("cart"))

        try:
            items = json.loads(cart_data)

        except (json.JSONDecodeError, TypeError):
            flash(
                "Invalid cart information. Please try again.",
                "danger"
            )
            return redirect(url_for("cart"))

        if not isinstance(items, list) or not items:
            flash("Your cart is empty!", "warning")
            return redirect(url_for("cart"))

        # PREPARE DATABASE ORDER ITEMS
        order_items = []

        for item in items:

            if not isinstance(item, dict):
                flash("Invalid product information.", "danger")
                return redirect(url_for("cart"))

            variant_id = item.get("variant_id")
            quantity = item.get("quantity")

            if variant_id is None or quantity is None:
                flash(
                    "Some cart products are not connected to the database. "
                    "Please remove them and add them again.",
                    "warning"
                )
                return redirect(url_for("cart"))

            try:
                variant_id = int(variant_id)
                quantity = int(quantity)

            except (ValueError, TypeError):
                flash(
                    "Invalid product or quantity information.",
                    "danger"
                )
                return redirect(url_for("cart"))

            if variant_id <= 0 or quantity <= 0:
                flash(
                    "Invalid product or quantity information.",
                    "danger"
                )
                return redirect(url_for("cart"))

            order_items.append({
                "variant_id": variant_id,
                "quantity": quantity
            })

        # CREATE DATABASE ORDER
        delivery_address = address + ", " + city

        success, result = create_order(
            customer_name=name,
            customer_phone=phone,
            delivery_address=delivery_address,
            items=order_items,
            customer_email=request.form.get("email") or None,
            user_id=session.get("user_id"),
            payment_method=payment_method,
            transaction_id=transaction_id
        )

        # ORDER FAILED
        if not success:
            print("CHECKOUT ORDER FAILED:", result)

            flash(
                "Order could not be submitted: " + str(result),
                "danger"
            )
            return redirect(url_for("checkout"))

        # ORDER SUCCESS
        print("ORDER RESULT:", result)

        return render_template(
            "thank_you.html",
            order=result,
            order_number=result.get("order_number"),
            total_amount=result.get("total_amount")
        )

    # GET REQUEST
    return render_template("checkout.html")


# =====================================
# END CHECKOUT PAGE
# =====================================


# =====================================
# LOGIN
# =====================================

@app.route("/login", methods=["GET", "POST"])
def login():

    if request.method == "POST":

        email = request.form.get(
            "email", ""
        ).strip().lower()

        password = request.form.get("password", "")

        selected_role = request.form.get(
            "role", "customer"
        )

        remember = request.form.get("remember")

        if not email or not password:

            flash(
                "Please enter email and password.",
                "danger"
            )

            return redirect(url_for("login"))

        if selected_role not in ("customer", "admin"):

            flash(
                "Invalid account role.",
                "danger"
            )

            return redirect(url_for("login"))

        user = authenticate_user(email, password)

        if user is None:

            flash(
                "Invalid email or password.",
                "danger"
            )

            return redirect(url_for("login"))

        if user["role"] != selected_role:

            flash(
                "Your account does not have this role.",
                "danger"
            )

            return redirect(url_for("login"))

      



        # SAVE PENDING REDIRECT BEFORE CLEARING SESSION
        next_page = session.pop(
            "after_login_redirect",
            None
        )

        session.clear()

        session["user_id"] = user["id"]
        session["user_name"] = user["name"]
        session["user_email"] = user["email"]
        session["user_role"] = user["role"]

        session.permanent = bool(remember)

        flash("Login successful!", "success")

        # ADMIN LOGIN
        if user["role"] == "admin":

            return redirect(
                url_for("admin_dashboard")
            )

        # CUSTOMER RETURNS TO CHECKOUT
        if next_page == "checkout":

            return redirect(
                url_for("checkout")
            )

        return redirect(
            url_for("customer_dashboard")
        )

    return render_template("login.html")


# =====================================
# REGISTER
# =====================================

@app.route("/register", methods=["GET", "POST"])
def register():

    if request.method == "POST":

        name = request.form.get(
            "name", ""
        ).strip()

        email = request.form.get(
            "email", ""
        ).strip().lower()

        phone = request.form.get(
            "phone", ""
        ).strip()

        password = request.form.get("password", "")

        confirm_password = request.form.get(
            "confirm_password", ""
        )

        if not all([
            name,
            email,
            phone,
            password,
            confirm_password
        ]):

            flash(
                "Please fill in all fields.",
                "danger"
            )

            return redirect(url_for("register"))

        if len(password) < 8:

            flash(
                "Password must contain at least 8 characters.",
                "danger"
            )

            return redirect(url_for("register"))

        if password != confirm_password:

            flash(
                "Passwords do not match.",
                "danger"
            )

            return redirect(url_for("register"))

        success, message = register_user(
            name=name,
            email=email,
            phone=phone,
            password=password
        )

        if success:

            flash(
                "Account created successfully. Please login.",
                "success"
            )

            return redirect(url_for("login"))

        flash(message, "danger")

        return redirect(url_for("register"))

    return render_template("register.html")


# =====================================
# LOGOUT
# =====================================

@app.route("/logout")
def logout():

    session.clear()

    flash(
        "You have been logged out.",
        "success"
    )

    return redirect(url_for("login"))


# =====================================
# CUSTOMER DASHBOARD
# =====================================

@app.route("/dashboard")
@login_required
def customer_dashboard():

    if session.get("user_role") != "customer":

        return redirect(
            url_for("admin_dashboard")
        )

    return render_template(
        "customer_dashboard.html"
    )


# =====================================
# ADMIN DASHBOARD
# =====================================

@app.route("/admin-dashboard", methods=["GET", "POST"])
@admin_required
def admin_dashboard():

    if request.method == "POST":

        order_id = request.form.get("order_id")
        new_status = request.form.get("order_status")

        allowed_statuses = [
            "pending",
            "confirmed",
            "processing",
            "shipped",
            "delivered",
            "cancelled"
        ]

        if new_status not in allowed_statuses:
            flash("Invalid order status.", "error")

        elif update_order_status(order_id, new_status):
            flash("Order status updated successfully!", "success")

        else:
            flash("Could not update order status.", "error")

        return redirect(url_for("admin_dashboard"))

    stats = get_admin_dashboard_stats()
    recent_orders = get_recent_orders(5)

    if stats is None:
        stats = {
            "total_customers": 0,
            "total_products": 0,
            "total_orders": 0,
            "pending_orders": 0,
            "delivered_sales": 0
        }

    return render_template(
        "admin_dashboard.html",
        stats=stats,
        recent_orders=recent_orders
    )
    
    
    
    
    
    #admin req
    
    
from functools import wraps

def admin_required(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):

        # Check whether user is logged in
        if "user_id" not in session:
            flash("Please login first.", "warning")
            return redirect(url_for("login"))

        # Check whether user is an admin
        if session.get("user_role") != "admin":
            flash("Access denied! Admin only.", "danger")
            return redirect(url_for("home"))

        return f(*args, **kwargs)

    return decorated_function


# =====================================
# ADMIN PRODUCT MANAGEMENT
# =====================================

@app.route("/admin-products", methods=["GET", "POST"])
@admin_required
def admin_products():

    if request.method == "POST":

        try:
            name = request.form.get("product_name", "").strip()
            category = request.form.get("product_category", "").strip()
            description = request.form.get("product_description", "").strip()
            price = float(request.form.get("product_price", 0))
            product_id = request.form.get("product_id", "").strip()

            colors = request.form.getlist("variant_color")
            stocks = request.form.getlist("variant_stock")
            statuses = request.form.getlist("variant_status")
            old_images = request.form.getlist("variant_old_image")
            images = request.files.getlist("variant_image")
            variant_ids = request.form.getlist("variant_id")

            if not name or not category or price <= 0:
                raise ValueError("Please enter valid product information.")

            if not colors:
                raise ValueError("At least one color variant is required.")

            if not (len(colors) == len(stocks) == len(statuses)):
                raise ValueError("Variant information is incomplete.")

            upload_folder = os.path.join(
                app.root_path, "static", "uploads", "products"
            )
            os.makedirs(upload_folder, exist_ok=True)

            variants = []

            availability_map = {
                "In Stock": "in_stock",
                "Pre-order": "pre_order",
                "Out of Stock": "out_of_stock",
                "in_stock": "in_stock",
                "pre_order": "pre_order",
                "out_of_stock": "out_of_stock"
            }

            for i, color in enumerate(colors):

                color = color.strip()
                stock = int(stocks[i])
                status = statuses[i]

                if not color or stock < 0:
                    raise ValueError("Invalid variant information.")

                availability = availability_map.get(status)

                if not availability:
                    raise ValueError("Invalid availability status.")

                image_file = images[i] if i < len(images) else None
                image_path = old_images[i] if i < len(old_images) else ""

                if image_file and image_file.filename:

                    extension = os.path.splitext(
                        secure_filename(image_file.filename)
                    )[1].lower()

                    allowed_extensions = {
                        ".jpg", ".jpeg", ".png", ".webp", ".gif"
                    }

                    if extension not in allowed_extensions:
                        raise ValueError("Unsupported image format.")

                    image_file.seek(0, os.SEEK_END)
                    file_size = image_file.tell()
                    image_file.seek(0)

                    if file_size > 5 * 1024 * 1024:
                        raise ValueError("Image must be 5 MB or less.")

                    filename = f"{uuid.uuid4().hex}{extension}"

                    image_file.save(
                        os.path.join(upload_folder, filename)
                    )

                    image_path = f"uploads/products/{filename}"

                if not image_path:
                    raise ValueError(
                        f"Please select an image for {color}."
                    )

                variant_id = (
                    int(variant_ids[i])
                    if i < len(variant_ids) and variant_ids[i].strip()
                    else None
                )

                variants.append({
                    "id": variant_id,
                    "color_name": color,
                    "stock": stock,
                    "availability": availability,
                    "image_path": image_path
                })

            if product_id:
                success, result = update_product(
                    int(product_id),
                    name,
                    category,
                    description,
                    price,
                    variants
                )
            else:
                success, result = add_product(
                    name,
                    category,
                    description,
                    price,
                    variants
                )

            if success:
                flash("Product saved successfully!", "success")
            else:
                flash(str(result), "error")

        except (ValueError, TypeError, IndexError) as error:
            flash(str(error), "error")

        return redirect(url_for("admin_products"))

    products = get_all_products()

    return render_template(
        "admin_products.html",
        products=products
    )


# =====================================
# GET PRODUCT FOR EDITING
# =====================================

@app.route("/api/admin/products/<int:product_id>")
@admin_required
def admin_get_product(product_id):

    product = get_product_by_id(product_id)

    if product is None:
        return {"error": "Product not found"}, 404

    return product


# =====================================
# DELETE PRODUCT
# =====================================

@app.route("/admin-products/delete/<int:product_id>", methods=["POST"])
@admin_required
def admin_delete_product(product_id):

    if delete_product(product_id):
        flash("Product deleted successfully!", "success")
    else:
        flash("Could not delete product.", "error")

    return redirect(url_for("admin_products"))


# =====================================
# ADMIN ORDER 
# =====================================

@app.route("/admin-orders", methods=["GET", "POST"])
@admin_required
def admin_orders():

    if request.method == "POST":

        order_id = request.form.get("order_id")
        new_status = request.form.get("order_status")

        allowed_statuses = [
            "pending",
            "confirmed",
            "processing",
            "shipped",
            "delivered",
            "cancelled"
        ]

        if new_status not in allowed_statuses:
            flash("Invalid order status.", "error")

        elif update_order_status(order_id, new_status):
            flash("Order status updated successfully!", "success")

        else:
            flash("Could not update order status.", "error")

        return redirect(url_for("admin_orders"))

    orders = get_all_orders()

    return render_template(
        "admin_orders.html",
        orders=orders
    )



# =====================================
# ADMIN CUSTOMER MANAGEMENT
# =====================================

@app.route("/admin-customers")
@admin_required
def admin_customers():

    connection = get_db_connection()

    try:
        customers = connection.execute("""
            SELECT
                u.id,
                u.name,
                u.email,
                u.phone,
                u.address,
                u.created_at,
                COUNT(o.id) AS total_orders
            FROM users u
            LEFT JOIN orders o ON u.id = o.user_id
            WHERE LOWER(u.role) = 'customer'
            GROUP BY u.id
            ORDER BY u.created_at DESC
        """).fetchall()

    finally:
        connection.close()

    return render_template(
        "admin_customers.html",
        customers=customers
    )


# =====================================
# ADMIN PAYMENT MANAGEMENT
# =====================================

@app.route("/admin-payments", methods=["GET", "POST"])
@admin_required
def admin_payments():

    if request.method == "POST":
        payment_id = request.form.get("payment_id")
        new_status = request.form.get("payment_status")

       
        
        allowed_statuses = [
    "pending",
    "verified",
    "rejected"
]

        if new_status not in allowed_statuses:
            flash("Invalid payment status.", "error")
        else:
            connection = get_db_connection()

            try:
                cursor = connection.execute(
                    """
                    UPDATE payments
                    SET payment_status = ?
                    WHERE id = ?
                    """,
                    (new_status, payment_id)
                )

                connection.commit()

                if cursor.rowcount > 0:
                    flash("Payment status updated successfully!", "success")
                else:
                    flash("Payment record not found.", "error")

            finally:
                connection.close()

        return redirect(url_for("admin_payments"))

    connection = get_db_connection()

    try:
        payments = connection.execute(
            """
            SELECT
                p.id AS payment_id,
                p.order_id,
                p.payment_method,
                p.transaction_id,
                p.payment_amount,
                p.payment_status,
                p.created_at,
                o.order_number,
                o.customer_name,
                o.customer_phone,
                u.email AS customer_email
            FROM payments p
            LEFT JOIN orders o ON p.order_id = o.id
            LEFT JOIN users u ON o.user_id = u.id
            ORDER BY p.created_at DESC
            """
        ).fetchall()

    finally:
        connection.close()

    return render_template(
        "admin_payments.html",
        payments=payments
    )

# =====================================
# CUSTOMER PROFILE
# =====================================

@app.route("/profile")
@login_required
def profile():

    return render_template("profile.html")


# =====================================
# CUSTOMER ORDERS
# =====================================
@app.route("/my-orders")
@login_required
def my_orders():

    user_id = session.get("user_id")

    if not user_id:
        flash("Please login to view your orders.", "warning")
        return redirect(url_for("login"))

    orders = get_customer_orders(user_id)

    return render_template(
        "my_orders.html",
        orders=orders
    )


# =====================================
# TRACK ORDER
# =====================================

# =====================================
# TRACK ORDER
# =====================================

@app.route("/track-order", methods=["GET", "POST"])
def track_order():

    order = None
    items = []
    timeline = []
    error = None

    if request.method == "POST":

        order_number = request.form.get("order_number", "").strip()

        if not order_number:
            error = "Please enter your Order Number."

        else:
            connection = get_db_connection()

            try:
                order = connection.execute(
                    """
                    SELECT
                        id,
                        order_number,
                        order_status,
                        created_at,
                        total_amount
                    FROM orders
                    WHERE order_number = ? COLLATE NOCASE
                    """,
                    (order_number,)
                ).fetchone()

                if order:
                    items = connection.execute(
                        """
                        SELECT
                            product_name,
                            color_name,
                            quantity
                        FROM order_items
                        WHERE order_id = ?
                        """,
                        (order["id"],)
                    ).fetchall()

            finally:
                connection.close()

            if not order:
                error = "Order not found. Please check your Order Number."

            else:
                stages = [
                    "Order Placed",
                    "Order Confirmed",
                    "Processing",
                    "Shipped",
                    "Delivered"
                ]

                status = (order["order_status"] or "pending").lower()

                status_steps = {
                    "pending": 0,
                    "confirmed": 1,
                    "processing": 2,
                    "shipped": 3,
                    "delivered": 4
                }

                current_step = status_steps.get(status, 0)

                for index, stage in enumerate(stages):

                    timeline.append({
                        "label": stage,
                        "completed": index < current_step,
                        "current": index == current_step
                    })

    return render_template(
        "track_order.html",
        order=order,
        items=items,
        timeline=timeline,
        error=error
    )

# =====================================
# DATABASE CONNECTION TEST
# =====================================

@app.route("/test-db")
def test_db():

    connection = get_db_connection()

    if connection is not None:

        connection.close()

        return (
            "Glamette Database Connected Successfully!"
        )

    return (
        "Database Connection Failed! "
        "Check Terminal for details."
    )


# =====================================
# RUN FLASK SERVER
# =====================================

if __name__ == "__main__":

    init_db()

    print("\n========== REGISTERED ROUTES ==========")

    for rule in app.url_map.iter_rules():
        print(rule)

    print("=======================================\n")

    app.run(
        debug=True,
        use_reloader=False
    )
