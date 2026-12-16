
from werkzeug.security import generate_password_hash, check_password_hash
import sqlite3

from Backend.db import get_db_connection


def register_user(name, email, phone, password, address=""):
    connection = get_db_connection()

    if not connection:
        return False, "Database connection failed."

    try:
        # Check whether email already exists
        cursor = connection.execute(
            "SELECT id FROM users WHERE email = ?",
            (email,)
        )

        if cursor.fetchone():
            return False, "This email is already registered."

        # Hash password before saving
        password_hash = generate_password_hash(password)

        connection.execute(
            """
            INSERT INTO users
            (name, email, phone, password_hash, address)
            VALUES (?, ?, ?, ?, ?)
            """,
            (name, email, phone, password_hash, address)
        )

        connection.commit()

        return True, "Registration successful."

    except sqlite3.Error as error:
        connection.rollback()
        print("Registration Error:", error)
        return False, "Registration failed."

    finally:
        connection.close()


def authenticate_user(email, password):
    connection = get_db_connection()

    if not connection:
        return None

    try:
        cursor = connection.execute(
            """
            SELECT id, name, email, password_hash, role
            FROM users
            WHERE email = ?
            """,
            (email,)
        )

        user = cursor.fetchone()

        if user and check_password_hash(
            user["password_hash"], password
        ):
            return {
                "id": user["id"],
                "name": user["name"],
                "email": user["email"],
                "role": user["role"]
            }

        return None

    except sqlite3.Error as error:
        print("Login Error:", error)
        return None

    finally:
        connection.close()
