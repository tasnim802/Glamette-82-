
import sqlite3
from Backend.db import get_db_connection


# =====================================
# ADD PRODUCT
# =====================================

def add_product(name, category, description, price, variants):
    connection = get_db_connection()

    if not connection:
        return False, "Database connection failed."

    try:
        cursor = connection.execute(
            """
            INSERT INTO products
            (name, category, description, price)
            VALUES (?, ?, ?, ?)
            """,
            (name, category, description, price)
        )

        product_id = cursor.lastrowid

        for variant in variants:
            connection.execute(
                """
                INSERT INTO product_variants
                (product_id, color_name, stock, availability, image_path)
                VALUES (?, ?, ?, ?, ?)
                """,
                (
                    product_id,
                    variant["color_name"],
                    variant.get("stock", 0),
                    variant.get("availability", "in_stock"),
                    variant.get("image_path")
                )
            )

        connection.commit()
        return True, product_id

    except (sqlite3.Error, KeyError, ValueError) as error:
        connection.rollback()
        print("Add Product Error:", error)
        return False, "Product could not be added."

    finally:
        connection.close()


# =====================================
# GET ALL ACTIVE PRODUCTS
# =====================================

def get_all_products():
    connection = get_db_connection()

    if not connection:
        return []

    try:
        cursor = connection.execute(
            """
            SELECT
                p.id,
                p.name,
                p.category,
                p.description,
                p.price,
                p.is_active,
                v.id AS variant_id,
                v.color_name,
                v.stock,
                v.availability,
                v.image_path
            FROM products p
            LEFT JOIN product_variants v
                ON p.id = v.product_id
            WHERE p.is_active = 1
            ORDER BY p.id DESC, v.id ASC
            """
        )

        rows = cursor.fetchall()
        products = {}

        for row in rows:
            product_id = row["id"]

            if product_id not in products:
                products[product_id] = {
                    "id": product_id,
                    "name": row["name"],
                    "category": row["category"],
                    "description": row["description"],
                    "price": float(row["price"]),
                    "is_active": bool(row["is_active"]),
                    "variants": []
                }

            if row["variant_id"] is not None:
                products[product_id]["variants"].append({
                    "id": row["variant_id"],
                    "color_name": row["color_name"],
                    "stock": row["stock"],
                    "availability": row["availability"],
                    "image_path": row["image_path"]
                })

        return list(products.values())

    except sqlite3.Error as error:
        print("Get Products Error:", error)
        return []

    finally:
        connection.close()


# =====================================
# GET SINGLE PRODUCT
# =====================================

def get_product_by_id(product_id):
    connection = get_db_connection()

    if not connection:
        return None

    try:
        cursor = connection.execute(
            """
            SELECT
                p.id,
                p.name,
                p.category,
                p.description,
                p.price,
                p.is_active,
                v.id AS variant_id,
                v.color_name,
                v.stock,
                v.availability,
                v.image_path
            FROM products p
            LEFT JOIN product_variants v
                ON p.id = v.product_id
            WHERE p.id = ? AND p.is_active = 1
            ORDER BY v.id ASC
            """,
            (product_id,)
        )

        rows = cursor.fetchall()

        if not rows:
            return None

        first = rows[0]

        product = {
            "id": first["id"],
            "name": first["name"],
            "category": first["category"],
            "description": first["description"],
            "price": float(first["price"]),
            "is_active": bool(first["is_active"]),
            "variants": []
        }

        for row in rows:
            if row["variant_id"] is not None:
                product["variants"].append({
                    "id": row["variant_id"],
                    "color_name": row["color_name"],
                    "stock": row["stock"],
                    "availability": row["availability"],
                    "image_path": row["image_path"]
                })

        return product

    except sqlite3.Error as error:
        print("Get Product Error:", error)
        return None

    finally:
        connection.close()


# =====================================
# UPDATE PRODUCT
# =====================================

def update_product(product_id, name, category, description, price, variants):
    connection = get_db_connection()

    if not connection:
        return False, "Database connection failed."

    try:
        cursor = connection.execute(
            """
            SELECT id FROM products
            WHERE id = ? AND is_active = 1
            """,
            (product_id,)
        )

        if not cursor.fetchone():
            return False, "Product not found."

        if not variants:
            return False, "At least one variant is required."

        connection.execute(
            """
            UPDATE products
            SET name = ?,
                category = ?,
                description = ?,
                price = ?
            WHERE id = ?
            """,
            (name, category, description, price, product_id)
        )

        retained_ids = []

        for variant in variants:
            variant_id = variant.get("id")

            if variant_id:
                cursor = connection.execute(
                    """
                    UPDATE product_variants
                    SET color_name = ?,
                        stock = ?,
                        availability = ?,
                        image_path = ?
                    WHERE id = ? AND product_id = ?
                    """,
                    (
                        variant["color_name"],
                        variant.get("stock", 0),
                        variant.get("availability", "in_stock"),
                        variant.get("image_path"),
                        variant_id,
                        product_id
                    )
                )

                if cursor.rowcount == 0:
                    raise ValueError("Invalid product variant.")

                retained_ids.append(int(variant_id))

            else:
                cursor = connection.execute(
                    """
                    INSERT INTO product_variants
                    (product_id, color_name, stock, availability, image_path)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (
                        product_id,
                        variant["color_name"],
                        variant.get("stock", 0),
                        variant.get("availability", "in_stock"),
                        variant.get("image_path")
                    )
                )

                retained_ids.append(cursor.lastrowid)

        placeholders = ", ".join("?" for _ in retained_ids)

        connection.execute(
            f"""
            DELETE FROM product_variants
            WHERE product_id = ?
            AND id NOT IN ({placeholders})
            """,
            (product_id, *retained_ids)
        )

        connection.commit()
        return True, product_id

    except (sqlite3.Error, KeyError, ValueError) as error:
        connection.rollback()
        print("Update Product Error:", error)
        return False, "Product could not be updated."

    finally:
        connection.close()


# =====================================
# DELETE PRODUCT (SOFT DELETE)
# =====================================

def delete_product(product_id):
    connection = get_db_connection()

    if not connection:
        return False

    try:
        cursor = connection.execute(
            """
            UPDATE products
            SET is_active = 0
            WHERE id = ? AND is_active = 1
            """,
            (product_id,)
        )

        connection.commit()
        return cursor.rowcount > 0

    except sqlite3.Error as error:
        connection.rollback()
        print("Delete Product Error:", error)
        return False

    finally:
        connection.close()
        
