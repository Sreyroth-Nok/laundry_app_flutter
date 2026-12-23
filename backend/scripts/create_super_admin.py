"""Create a Super Admin account (PRD 3.4: never through public registration).

Run from the backend folder:

    python -m scripts.create_super_admin --name "Admin" --phone 012345678 --email admin@washmate.local

You will be asked for the password (it is not shown while typing).
"""

import argparse
import getpass
import sys

from app.core.errors import AppError
from app.core.phone import normalize_phone
from app.db.session import SessionLocal
from app.models import User
from app.models.enums import UserRole
from app.services.auth_service import create_user


def create_super_admin(db, *, name: str, phone: str, email: str | None, password: str) -> User:
    if len(password) < 8:
        raise AppError(422, "VALIDATION_ERROR", "Password must be at least 8 characters.")
    user = create_user(
        db,
        name=name.strip(),
        phone=normalize_phone(phone),
        email=email.lower() if email else None,
        password=password,
        role=UserRole.SUPER_ADMIN,
    )
    db.commit()
    return user


def main() -> int:
    parser = argparse.ArgumentParser(description="Create a WashMate Super Admin.")
    parser.add_argument("--name", required=True)
    parser.add_argument("--phone", required=True)
    parser.add_argument("--email")
    args = parser.parse_args()

    password = getpass.getpass("Password (min 8 characters): ")
    if password != getpass.getpass("Repeat password: "):
        print("Passwords do not match.", file=sys.stderr)
        return 1

    with SessionLocal() as db:
        try:
            user = create_super_admin(
                db, name=args.name, phone=args.phone, email=args.email, password=password
            )
        except (AppError, ValueError) as exc:
            print(f"Error: {getattr(exc, 'message', exc)}", file=sys.stderr)
            return 1
    print(f"Super Admin created: id={user.id}, phone={user.phone}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
