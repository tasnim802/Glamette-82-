
import sqlite3

from Backend.db import get_db_connection


# =====================================
# CHECK ADMIN ROLE
# =====================================

def is_admin(user_id):

    connection = get_db_connection()

    if not connection:
        return False

    try:
        cursor = connection.execute(
            """
            SELECT id
            FROM users
            WHERE id = ? AND role = 'admin'
            """,
            (user_id,)
        )

        return cursor.fetchone() is not None

    except sqlite3.Error as error:
        print("Admin Verification Error:", error)
        return False

    finally:
        connection.close()


# =====================================
# ADMIN DASHBOARD STATISTICS
# =====================================

def get_admin_dashboard_stats():

    connection = get_db_connection()

    if not connection:
        return None

    try:
        cursor = connection.execute(
            """
            SELECT
                (SELECT COUNT(*) FROM users
                 WHERE role = 'customer') AS total_customers,

                (SELECT COUNT(*) FROM products
                 WHERE is_active = 1) AS total_products,

                (SELECT COUNT(*) FROM orders) AS total_orders,

                (SELECT COUNT(*) FROM orders
                 WHERE order_status = 'pending') AS pending_orders,

                (SELECT COALESCE(SUM(total_amount), 0)
                 FROM orders
                 WHERE order_status = 'delivered') AS delivered_sales
            """
        )

        result = cursor.fetchone()

        return dict(result) if result else None

    except sqlite3.Error as error:
        print("Admin Dashboard Error:", error)
        return None

    finally:
        connection.close()


# =====================================
# GET ALL CUSTOMERS
# =====================================

def get_all_customers():

    connection = get_db_connection()

    if not connection:
        return []

    try:
        cursor = connection.execute(
            """
            SELECT id, name, email, phone, created_at
            FROM users
            WHERE role = 'customer'
            ORDER BY created_at DESC
            """
        )

        return [dict(row) for row in cursor.fetchall()]

    except sqlite3.Error as error:
        print("Customer List Error:", error)
        return []

    finally:
        connection.close()




# =====================================
# GET RECENT ORDERS
# =====================================

def get_recent_orders(limit=5):

    connection = get_db_connection()

    if not connection:
        return []

    try:
        cursor = connection.execute(
            """
            SELECT
                id,
                order_number,
                customer_name,
                total_amount,
                order_status,
                created_at
            FROM orders
            ORDER BY created_at DESC
            LIMIT ?
            """,
            (limit,)
        )

        return [dict(row) for row in cursor.fetchall()]

    except sqlite3.Error as error:
        print("Recent Orders Error:", error)
        return []

    finally:
        connection.close()