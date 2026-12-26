import os
import json
import hashlib
import uuid
from pathlib import Path
from datetime import datetime, timezone

import requests
from dotenv import load_dotenv


# ==========================================
# CONFIGURATION
# ==========================================

BASE_DIR = Path(__file__).resolve().parent

load_dotenv(Path.home() / ".nlt-agent.env")

SUPABASE_URL = os.getenv("SUPABASE_URL", "").rstrip("/")
SUPABASE_KEY = os.getenv("SUPABASE_SECRET_KEY", "")

JSON_FILE = BASE_DIR / "output" / "hotels.json"

if not SUPABASE_URL.startswith("https://"):
    raise SystemExit("Erreur : SUPABASE_URL invalide.")

if not SUPABASE_KEY:
    raise SystemExit("Erreur : clé Supabase manquante.")

if not (
    SUPABASE_KEY.startswith("sb_secret_")
    or SUPABASE_KEY.startswith("eyJ")
):
    raise SystemExit("Erreur : utilisez une clé secrète Supabase.")

API_URL = f"{SUPABASE_URL}/rest/v1"

SESSION = requests.Session()

SESSION.headers.update({
    "apikey": SUPABASE_KEY,
    "Content-Type": "application/json"
})

# Compatibilité avec l'ancienne clé service_role
if SUPABASE_KEY.startswith("eyJ"):
    SESSION.headers["Authorization"] = (
        f"Bearer {SUPABASE_KEY}"
    )


# ==========================================
# FONCTIONS UTILITAIRES
# ==========================================

def now():
    return datetime.now(timezone.utc).isoformat()


def nullable(value):
    return None if value == "" else value


def integer(value):
    if value is None or value == "":
        return None

    return int(value)


def api_request(method, table, data, params=None,
                upsert=False):

    preference = "return=minimal"

    if upsert:
        preference += ",resolution=merge-duplicates"

    response = SESSION.request(
        method,
        f"{API_URL}/{table}",
        json=data,
        params=params,
        headers={"Prefer": preference},
        timeout=30
    )

    if not response.ok:
        details = response.text[:500].replace(
            SUPABASE_KEY, "[SECRET]"
        )

        raise RuntimeError(
            f"{table} : HTTP {response.status_code}"
            f" - {details}"
        )


# ==========================================
# PREPARATION DES HOTELS
# ==========================================

def prepare_hotel(hotel):

    return {
        "hotel_id": str(hotel["hotel_id"]),
        "name": hotel["name"],
        "city": nullable(hotel.get("city")),
        "country": nullable(hotel.get("country")),
        "address": nullable(hotel.get("address")),
        "stars": integer(hotel.get("stars")),

        "listed_from_tnd": nullable(
            hotel.get("listed_from_tnd")
        ),

        "price_basis": hotel.get("price_basis"),
        "availability": hotel.get("availability"),

        "amenities": hotel.get("amenities") or [],
        "rooms": hotel.get("rooms") or [],
        "photo_urls": hotel.get("photo_urls") or [],

        "source_url": hotel.get("source_url"),

        "observed_at": hotel.get("observed_at"),
        "synced_at": now()
    }


# ==========================================
# PREPARATION DES OFFRES
# ==========================================

def prepare_offer(offer):

    hotel_id = offer.get("hotel_id")

    row = {
        "hotel_id": str(hotel_id) if hotel_id else None,
        "name": offer.get("name"),
        "tag": offer.get("tag"),

        "listed_price_tnd": nullable(
            offer.get("listed_price_tnd")
        ),

        "price_basis": offer.get("price_basis"),

        "check_in": nullable(offer.get("check_in")),
        "check_out": nullable(offer.get("check_out")),

        "adults": integer(offer.get("adults")),
        "children": integer(offer.get("children")),
        "rooms": integer(offer.get("rooms")),

        "discount_percent": nullable(
            offer.get("discount_percent")
        ),

        "booking_valid_until": nullable(
            offer.get("booking_valid_until")
        ),

        "availability": offer.get("availability"),
        "source_url": offer.get("source_url"),

        "observed_at": offer.get("observed_at"),
        "synced_at": now()
    }

    # Identifiant stable pour éviter les doublons.
    # Le prix peut changer sans créer une nouvelle offre.

    identity = [
        row["hotel_id"] or row["source_url"],
        row["tag"],
        row["check_in"],
        row["check_out"],
        row["adults"],
        row["children"],
        row["rooms"],
        row["price_basis"]
    ]

    row["offer_key"] = hashlib.sha256(
        json.dumps(
            identity,
            ensure_ascii=False
        ).encode("utf-8")
    ).hexdigest()

    return row


# ==========================================
# SYNCHRONISATION PAR LOTS
# ==========================================

def upsert_rows(table, rows, primary_key):

    unique_rows = {
        row[primary_key]: row
        for row in rows
    }

    rows = list(unique_rows.values())

    for start in range(0, len(rows), 100):

        batch = rows[start:start + 100]

        api_request(
            "POST",
            table,
            batch,
            params={"on_conflict": primary_key},
            upsert=True
        )

        print(
            f"{table} : "
            f"{start + len(batch)}/{len(rows)}"
        )

    return len(rows)


# ==========================================
# PROGRAMME PRINCIPAL
# ==========================================

def main():

    print("=" * 45)
    print("NO LIMITS TRAVELS BY EYA")
    print("SYNCHRONISATION SUPABASE")
    print("=" * 45)

    if not JSON_FILE.exists():

        raise SystemExit(
            "Le fichier output/hotels.json est introuvable."
        )

    with JSON_FILE.open(
        "r",
        encoding="utf-8-sig"
    ) as file:

        data = json.load(file)

    hotels = [
        prepare_hotel(hotel)
        for hotel in data["hotels"]
    ]

    offers = [
        prepare_offer(offer)
        for offer in data["offers"]
    ]

    errors = data.get("errors") or []

    if not hotels and not offers:
        raise SystemExit("Aucune donnée à synchroniser.")

    run_id = str(uuid.uuid4())

    api_request(
        "POST",
        "sync_runs",
        {
            "id": run_id,
            "status": "running",
            "discovered_count": data.get(
                "discovered_count", 0
            ),
            "hotels_received": len(hotels),
            "offers_received": len(offers),
            "errors_count": len(errors)
        }
    )

    try:

        hotels_count = upsert_rows(
            "hotel_catalogue",
            hotels,
            "hotel_id"
        )

        offers_count = upsert_rows(
            "hotel_promotions",
            offers,
            "offer_key"
        )

        api_request(
            "PATCH",
            "sync_runs",
            {
                "status": "partial" if errors else "success",
                "finished_at": now()
            },
            params={"id": f"eq.{run_id}"}
        )

        print("=" * 45)
        print("SYNCHRONISATION TERMINEE")
        print(f"Hotels synchronises : {hotels_count}")
        print(f"Offres synchronisees : {offers_count}")

        print(
            "Liens photos :",
            sum(len(h["photo_urls"]) for h in hotels)
        )

        print(f"Erreurs de collecte : {len(errors)}")
        print("=" * 45)

    except Exception as error:

        message = str(error).replace(
            SUPABASE_KEY,
            "[SECRET]"
        )

        try:

            api_request(
                "PATCH",
                "sync_runs",
                {
                    "status": "failed",
                    "finished_at": now(),
                    "error_message": message
                },
                params={"id": f"eq.{run_id}"}
            )

        except Exception:
            print("Impossible de mettre à jour le journal.")

        raise SystemExit(f"ERREUR : {message}")


if __name__ == "__main__":
    main()