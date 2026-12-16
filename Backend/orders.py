
from decimal import Decimal, InvalidOperation
from uuid import uuid4
import sqlite3

from Backend.db import get_db_connection


# =====================================
# CREATE ORDER
# =====================================

def create_order(
    customer_name,
    customer_phone,
    delivery_address,
    items,
    customer_email=None,
    user_id=None,
    delivery_charge=Decimal("0.00"),
    payment_method="Cash on Delivery",
    transaction_id=None
):

    if not items:
        return False, "Your cart is empty."

    connection = get_db_connection()

    if connection is None:
        return False, "Database connection failed."

    try:
        subtotal = Decimal("0.00")
        prepared_items = []

        # Validate and prepare products
        for item in items:

            variant_id = int(item["variant_id"])
            quantity = int(item["quantity"])

            if variant_id <= 0 or quantity <= 0:
                raise ValueError("Invalid product or quantity.")

            cursor = connection.execute(
                """
                SELECT
                    p.id AS product_id,
                    p.name AS product_name,
                    p.price,
                    p.is_active,
                    v.id AS variant_id,
                    v.color_name,
                    v.stock,
                    v.availability
                FROM product_variants v
                JOIN products p ON p.id = v.product_id
                WHERE v.id = ?
                """,
                (variant_id,)
            )

            product = cursor.fetchone()

            if not product:
                raise ValueError("Product variant not found.")

            if not product["is_active"]:
                raise ValueError(
                    f"{product['product_name']} is unavailable."
                )

            availability = product["availability"]

            if availability == "out_of_stock":
                raise ValueError(
                    f"{product['product_name']} is out of stock."
                )

            if availability == "in_stock":
                if int(product["stock"] or 0) < quantity:
                    raise ValueError(
                        f"Not enough stock for {product['product_name']}."
                    )

            price = Decimal(str(product["price"]))

            if price < 0:
                raise ValueError("Invalid product price.")

            item_total = price * quantity
            subtotal += item_total

            prepared_items.append({
                "product_id": product["product_id"],
                "variant_id": product["variant_id"],
                "product_name": product["product_name"],
                "color_name": product["color_name"],
                "quantity": quantity,
                "unit_price": price,
                "item_total": item_total,
                "availability": availability
            })

        # Calculate total
        delivery_charge = Decimal(str(delivery_charge))

        if delivery_charge < 0:
            raise ValueError("Invalid delivery charge.")

        total_amount = subtotal + delivery_charge

        order_number = "GLM-" + uuid4().hex[:10].upper()

        # =====================================
        # INSERT ORDER
        # =====================================

        cursor = connection.execute(
            """
            INSERT INTO orders (
                order_number,
                user_id,
                customer_name,
                customer_phone,
                customer_email,
                delivery_address,
                subtotal,
                delivery_charge,
                total_amount
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                order_number,
                user_id,
                customer_name,
                customer_phone,
                customer_email,
                delivery_address,
                str(subtotal),
                str(delivery_charge),
                str(total_amount)
            )
        )

        order_id = cursor.lastrowid

        # =====================================
        # INSERT ORDER ITEMS
        # =====================================

        for item in prepared_items:

            connection.execute(
                """
                INSERT INTO order_items (
                    order_id,
                    product_id,
                    variant_id,
                    product_name,
                    color_name,
                    quantity,
                    unit_price,
                    item_total
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    order_id,
                    item["product_id"],
                    item["variant_id"],
                    item["product_name"],
                    item["color_name"],
                    item["quantity"],
                    str(item["unit_price"]),
                    str(item["item_total"])
                )
            )

            # Reduce stock only for ready-stock products
            if item["availability"] == "in_stock":

                connection.execute(
                    """
                    UPDATE product_variants
                    SET stock = stock - ?
                    WHERE id = ?
                    """,
                    (
                        item["quantity"],
                        item["variant_id"]
                    )
                )

        # =====================================
        # INSERT PAYMENT
        # =====================================

        connection.execute(
            """
            INSERT INTO payments (
                order_id,
                payment_method,
                transaction_id,
                payment_amount
            )
            VALUES (?, ?, ?, ?)
            """,
            (
                order_id,
                payment_method,
                transaction_id,
                str(total_amount)
            )
        )

        # Save everything together
        connection.commit()

        print("ORDER SAVED SUCCESSFULLY:", order_number)

        return True, {
            "order_id": order_id,
            "order_number": order_number,
            "total_amount": float(total_amount)
        }

    except (
        sqlite3.Error,
        ValueError,
        TypeError,
        KeyError,
        InvalidOperation
    ) as error:

        connection.rollback()

        print("CREATE ORDER ERROR:", repr(error))

        return False, str(error)

    except Exception as error:

        connection.rollback()

        print("UNEXPECTED ORDER ERROR:", repr(error))

        return False, "An unexpected error occurred."

    finally:
        connection.close()


# =====================================
# GET CUSTOMER ORDERS
# =====================================

def get_customer_orders(user_id):

    connection = get_db_connection()

    if connection is None:
        return []

    try:
        cursor = connection.execute(
            """
            SELECT *
            FROM orders
            WHERE user_id = ?
            ORDER BY created_at DESC
            """,
            (user_id,)
        )

        return [
            dict(row) for row in cursor.fetchall()
        ]

    except sqlite3.Error as error:

        print("CUSTOMER ORDERS ERROR:", repr(error))
        return []

    finally:
        connection.close()


# =====================================
# GET ORDER DETAILS
# =====================================

def get_order_details(order_number):

    connection = get_db_connection()

    if connection is None:
        return None

    try:
        cursor = connection.execute(
            """
            SELECT *
            FROM orders
            WHERE order_number = ?
            """,
            (order_number,)
        )

        order_row = cursor.fetchone()

        if not order_row:
            return None

        order = dict(order_row)

        cursor = connection.execute(
            """
            SELECT *
            FROM order_items
            WHERE order_id = ?
            """,
            (order["id"],)
        )

        order["items"] = [
            dict(row) for row in cursor.fetchall()
        ]

        return order

    except sqlite3.Error as error:

        print("ORDER DETAILS ERROR:", repr(error))
        return None

    finally:
        connection.close()


# =====================================
# GET ALL ORDERS (ADMIN)
# =====================================

def get_all_orders():

    connection = get_db_connection()

    if connection is None:
        return []

    try:
        cursor = connection.execute(
            """
            SELECT *
            FROM orders
            ORDER BY created_at DESC
            """
        )

        return [
            dict(row) for row in cursor.fetchall()
        ]

    except sqlite3.Error as error:

        print("ALL ORDERS ERROR:", repr(error))
        return []

    finally:
        connection.close()


# =====================================
# UPDATE ORDER STATUS (ADMIN)
# =====================================

def update_order_status(order_id, status):

    allowed_statuses = {
        "pending",
        "confirmed",
        "processing",
        "shipped",
        "delivered",
        "cancelled"
    }

    if status not in allowed_statuses:
        return False

    connection = get_db_connection()

    if connection is None:
        return False

    try:
        cursor = connection.execute(
            """
            UPDATE orders
            SET order_status = ?
            WHERE id = ?
            """,
            (status, order_id)
        )

        connection.commit()

        return cursor.rowcount > 0

    except sqlite3.Error as error:

        connection.rollback()

        print("UPDATE ORDER STATUS ERROR:", repr(error))
        return False

    finally:
        connection.close()
