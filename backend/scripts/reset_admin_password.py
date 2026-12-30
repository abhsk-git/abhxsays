import getpass
import os

from sqlalchemy import select

from app.main import Admin, SessionLocal, hash_password


def main():
    username = os.getenv("ADMIN_USERNAME", "admin")
    password = getpass.getpass(f"New password for {username}: ")
    confirmation = getpass.getpass("Confirm new password: ")
    if password != confirmation:
        raise SystemExit("Passwords do not match.")
    if len(password) < 12:
        raise SystemExit("Password must be at least 12 characters.")

    with SessionLocal() as db:
        admin = db.scalar(select(Admin).where(Admin.username == username))
        if not admin:
            raise SystemExit(f"Admin account not found: {username}")
        admin.password_hash = hash_password(password)
        db.commit()
    print(f"Password updated for {username}.")


if __name__ == "__main__":
    main()
