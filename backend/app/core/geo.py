import math
from decimal import Decimal

EARTH_RADIUS_KM = 6371


def haversine_km(lat1: Decimal | float, lng1: Decimal | float, lat2: Decimal | float, lng2: Decimal | float) -> float:
    """Straight-line distance between two points on Earth, in km.
    Same formula the database uses in discovery_service._distance_km."""
    p1, l1, p2, l2 = (math.radians(float(x)) for x in (lat1, lng1, lat2, lng2))
    h = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin((l2 - l1) / 2) ** 2
    return EARTH_RADIUS_KM * 2 * math.asin(math.sqrt(h))
