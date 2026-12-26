const express = require("express");
const path = require("path");
const os = require("os");

require("dotenv").config({
    path: path.join(os.homedir(), ".nlt-agent.env")
});

const router = express.Router();

const SUPABASE_URL = (
    process.env.SUPABASE_URL || ""
).replace(/\/+$/, "");

const SUPABASE_KEY =
    process.env.SUPABASE_SECRET_KEY || "";


// ==========================================
// CONNEXION SUPABASE
// ==========================================

async function getData(table, filters = {}) {

    if (!SUPABASE_URL.startsWith("https://") ||
        !SUPABASE_KEY) {

        throw new Error(
            "Configuration Supabase manquante."
        );
    }

    const url = new URL(
        `${SUPABASE_URL}/rest/v1/${table}`
    );

    Object.entries(filters).forEach(([key, value]) => {
        url.searchParams.set(key, value);
    });

    const headers = {
        "apikey": SUPABASE_KEY,
        "Accept": "application/json"
    };

    // Compatibilité ancienne clé service_role

    if (SUPABASE_KEY.startsWith("eyJ")) {
        headers.Authorization = `Bearer ${SUPABASE_KEY}`;
    }

    const response = await fetch(url, {
        method: "GET",
        headers,
        redirect: "error",
        signal: AbortSignal.timeout(15000)
    });

    if (!response.ok) {
        throw new Error(
            `Supabase HTTP ${response.status}`
        );
    }

    return response.json();
}


// ==========================================
// FORMAT DES HOTELS
// ==========================================

function formatHotel(hotel) {

    const photos = Array.isArray(hotel.photo_urls)
        ? hotel.photo_urls.filter(url =>
            typeof url === "string" &&
            url.startsWith("https://")
        )
        : [];

    return {

        id: String(hotel.hotel_id),

        externalHotelId: String(hotel.hotel_id),

        name: hotel.name,

        cityName: hotel.city,

        country: hotel.country,

        address: hotel.address,

        starRating: hotel.stars,

        photo: photos[0] || null,

        photos: photos,

        amenities: hotel.amenities || [],

        rooms: hotel.rooms || [],

        price: hotel.listed_from_tnd,

        priceBasis: hotel.price_basis,

        availability: hotel.availability,

        indicative: true,

        observedAt: hotel.observed_at,

        updatedAt: hotel.synced_at

    };
}


// ==========================================
// FORMAT DES OFFRES
// ==========================================

function formatOffer(offer) {

    return {

        id: offer.offer_key,

        hotelId: offer.hotel_id,

        hotelName: offer.name,

        tag: offer.tag,

        price: offer.listed_price_tnd,

        currency: "TND",

        priceBasis: offer.price_basis,

        checkIn: offer.check_in,

        checkOut: offer.check_out,

        adults: offer.adults,

        children: offer.children,

        rooms: offer.rooms,

        discountPercent: offer.discount_percent,

        bookingValidUntil: offer.booking_valid_until,

        availability: offer.availability,

        indicative: true,

        observedAt: offer.observed_at

    };
}


// ==========================================
// PREVIEW LOCALE AVANT PUBLICATION
// ==========================================

router.use((req, res, next) => {

    if (
        process.env.NODE_ENV === "production" &&
        process.env.NLT_CATALOGUE_PUBLIC !== "true"
    ) {

        return res.status(403).json({
            success: false,
            message: "Catalogue non autorisé à la publication"
        });
    }

    next();
});


// ==========================================
// GET /api/catalogue/hotels
// ==========================================

router.get("/hotels", async (req, res) => {

    try {

        const filters = {
            select: "*",
            order: "name.asc",
            limit: "1000"
        };

        if (
            typeof req.query.city === "string" &&
            req.query.city.trim()
        ) {
            filters.city = `eq.${req.query.city.trim()}`;
        }

        const data = await getData(
            "hotel_catalogue",
            filters
        );

        const hotels = data.map(formatHotel);

        res.json({
            success: true,
            total: hotels.length,
            hotels
        });

    } catch (error) {

        console.error("CATALOGUE :", error.message);

        res.status(502).json({
            success: false,
            message: "Impossible de charger les hôtels"
        });

    }

});


// ==========================================
// GET /api/catalogue/hotels/:id
// ==========================================

router.get("/hotels/:id", async (req, res) => {

    try {

        const hotelId = String(req.params.id);

        if (!/^\d+$/.test(hotelId)) {

            return res.status(400).json({
                success: false,
                message: "Identifiant hôtel invalide"
            });
        }

        const hotels = await getData(
            "hotel_catalogue",
            {
                select: "*",
                hotel_id: `eq.${hotelId}`,
                limit: "1"
            }
        );

        if (!hotels.length) {

            return res.status(404).json({
                success: false,
                message: "Hôtel introuvable"
            });

        }

        const offers = await getData(
            "hotel_promotions",
            {
                select: "*",
                hotel_id: `eq.${hotelId}`,
                order: "listed_price_tnd.asc"
            }
        );

        res.json({

            success: true,

            hotel: formatHotel(hotels[0]),

            offers: offers.map(formatOffer),

            message: "Tarifs indicatifs à confirmer"

        });

    } catch (error) {

        console.error("DETAILS :", error.message);

        res.status(502).json({
            success: false,
            message: "Impossible de charger les détails"
        });

    }

});


// ==========================================
// GET /api/catalogue/offers
// ==========================================

router.get("/offers", async (req, res) => {

    try {

        const data = await getData(
            "hotel_promotions",
            {
                select: "*",
                order: "listed_price_tnd.asc",
                limit: "1000"
            }
        );

        const offers = data.map(formatOffer);

        res.json({

            success: true,

            total: offers.length,

            offers,

            message: "Offres collectées à vérifier"

        });

    } catch (error) {

        console.error("OFFRES :", error.message);

        res.status(502).json({
            success: false,
            message: "Impossible de charger les offres"
        });

    }

});


module.exports = router;