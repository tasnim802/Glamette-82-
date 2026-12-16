
import sqlite3

connection = sqlite3.connect("glamette.db")

email = "tasnims403@gmail.com"

cursor = connection.execute(
    "UPDATE users SET role = ? WHERE email = ?",
    ("admin", email)
)

connection.commit()

result = connection.execute(
    "SELECT email, role FROM users WHERE email = ?",
    (email,)
).fetchone()

print("Account:", result)

connection.close()
