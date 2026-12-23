import re

_E164 = re.compile(r"^\+\d{8,15}$")


def normalize_phone(raw: str) -> str:
    """Store every phone number in one format, so "012 345 678" and "+85512345678"
    count as the same number (users.phone is unique).

    Cambodian local numbers (starting with 0) become +855...
    """
    phone = re.sub(r"[\s\-().]", "", raw.strip())
    if phone.startswith("00"):
        phone = "+" + phone[2:]
    elif phone.startswith("0"):
        phone = "+855" + phone[1:]
    elif phone.startswith("855"):
        phone = "+" + phone
    if not _E164.match(phone):
        raise ValueError("Enter a valid phone number, e.g. 012 345 678 or +855 12 345 678")
    return phone
