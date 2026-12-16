
import sqlite3
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

DATABASE_PATH = BASE_DIR / "glamette.db"
SCHEMA_PATH = BASE_DIR / "Database" / "schema.sql"


def get_db_connection():
    try:
        connection = sqlite3.connect(
            DATABASE_PATH,
            timeout=20
        )

        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")

        return connection

    except sqlite3.Error as error:
        print("Database Connection Error:", error)
        return None


def init_db():
    connection = get_db_connection()

    if connection is None:
        return False

    try:
        if not SCHEMA_PATH.exists():
            print("Database schema file not found:", SCHEMA_PATH)
            return False

        with open(SCHEMA_PATH, "r", encoding="utf-8") as file:
            schema = file.read()

        connection.executescript(schema)
        print("Glamette SQLite Database Initialized Successfully!")

        return True

    except (sqlite3.Error, OSError) as error:
        print("Database Initialization Error:", error)
        return False

    finally:
        connection.close()


def check_db_connection():
    connection = get_db_connection()

    if connection is None:
        return False

    try:
        connection.execute("SELECT 1")
        print("Glamette SQLite Database Connected Successfully!")
        return True

    except sqlite3.Error as error:
        print("Database Test Failed:", error)
        return False

    finally:
        connection.close()
