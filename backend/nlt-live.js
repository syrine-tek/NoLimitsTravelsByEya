/* No Limits Travels by Eya — routeur live.
   À monter via app.use("/api", require("./nlt-live.js"))
   uniquement lorsque NLT_MODE=live et que le fournisseur autorise l'intégration.
   Node.js 22+ / Express. Aucune réservation ni transmission de données clients. */
"use strict";

const express = require("express");
const router = express.Router();
const BASE_URL = "https://www.nolimitstravels.tn/api/hotels";
const CACHE_MS = 10 * 60 * 1000;
const cache = new Map();
const pending = new Map();
let searchBusy = false;
let lastSearch = 0;
let blocked = false;
let retryAfter = 0;

class ProviderError extends Error {
    constructor(message, status = 503) {
        super(message); this.status = status;
    }
}

async function fetchNLT(endpoint, body) {
    if (blocked) {
        throw new ProviderError("Accès fournisseur refusé. Vérifiez l'autorisation auprès de l'agence principale.");
    }
    if (Date.now() < retryAfter) {
        throw new ProviderError("Service fournisseur temporairement limité. Réessayez plus tard.", 429);
    }

    const response = await fetch(`${BASE_URL}/${endpoint}`, {
        method: body ? "POST" : "GET",
        headers: body ? { "Content-Type": "application/json", Accept: "application/json" }
            : { Accept: "application/json" },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(15000),
        redirect: "error"
    });

    if (response.status === 401 || response.status === 403) {
        blocked = true;
        throw new ProviderError("Accès fournisseur refusé. Contactez l'agence principale avant de reprendre.");
    }
    if (response.status === 429) {
        const header = response.headers.get("retry-after");
        const headerSeconds = header ? Number(header) : NaN;
        const headerDate = header ? Date.parse(header) : NaN;
        const delay = Number.isFinite(headerSeconds)
            ? headerSeconds * 1000
            : Number.isFinite(headerDate) ? headerDate - Date.now() : 60000;
        retryAfter = Date.now() + Math.max(60000, delay);
        throw new ProviderError("Limite du fournisseur atteinte. Réessayez plus tard.", 429);
    }
    if (!response.ok) throw new ProviderError("Service fournisseur indisponible.");
    const data = await response.json();
    if (data?.success !== true) throw new ProviderError("Réponse fournisseur non exploitable.");
    return data;
}

async function getCached(key, loader) {
    if (blocked) throw new ProviderError("Accès fournisseur refusé. Vérifiez l’autorisation auprès de l’agence principale.");
    const now = Date.now();
    for (const [k, v] of cache) if (v.expires <= now) cache.delete(k);
    if (cache.has(key)) return cache.get(key).data;
    if (pending.has(key)) return pending.get(key);

    const task = (async () => {
        try {
            const data = await loader();
            if (cache.size >= 64) cache.delete(cache.keys().next().value);
            cache.set(key, { data, expires: Date.now() + CACHE_MS });
            return data;
        } finally {
            pending.delete(key);
        }
    })();
    pending.set(key, task);
    return task;
}

function fail(res, error) {
    // Ne pas journaliser de réponses brutes ni de jetons.
    if (error instanceof ProviderError) {
        console.error("[NLT]", error.message);
        return res.status(error.status).json({ success: false, message: error.message });
    }
    console.error("[NLT] Échec de communication ou format inattendu");
    return res.status(503).json({ success: false, message: "Service hôtelier temporairement indisponible." });
}

function validId(value) {
    return (typeof value === "string" || typeof value === "number") &&
        /^\d{1,10}$/.test(String(value)) && Number(value) > 0 && Number.isSafeInteger(Number(value));
}

function validDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value + "T00:00:00Z");
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === value;
}

function validRooms(rooms) {
    return Array.isArray(rooms) && rooms.length >= 1 && rooms.length <= 3 &&
        rooms.every(room => room && Number.isInteger(room.adults) &&
            room.adults >= 1 && room.adults <= 4 && Number.isInteger(room.children) &&
            room.children >= 0 && room.children <= 3 &&
            Array.isArray(room.childrenAges) && room.childrenAges.length === room.children &&
            room.childrenAges.every(age => Number.isInteger(age) && age >= 0 && age <= 17));
}

function publicText(value, limit = 500) {
    return typeof value === "string" ? value.trim().slice(0, limit) : "";
}

function coordinate(value, limit) {
    if (value == null || value === "" || !["string", "number"].includes(typeof value) ||
        (typeof value === "string" && !value.trim())) return null;
    const n = Number(value);
    return Number.isFinite(n) && Math.abs(n) <= limit ? n : null;
}

function safePhoto(value) {
    if (typeof value !== "string") return null;
    try {
        const url = new URL(value);
        if (url.protocol !== "https:" || url.username || url.password || url.search ||
            !["admin.mygo.co", "www.nolimitstravels.tn", "nolimitstravels.tn"].includes(url.hostname)) return null;
        return url.href;
    } catch { return null; }
}

function getHotelPhotos(hotel) {
    // N'activer que si les droits de réutilisation des images sont confirmés.
    if (process.env.NLT_PHOTOS !== "true") return [];
    const candidates = [
        hotel.mainImage?.url,
        ...(Array.isArray(hotel.images) ? hotel.images.map(img => img?.url) : [])
    ];
    return [...new Set(candidates.map(safePhoto).filter(Boolean))].slice(0, 12);
}

router.get("/cities", async (req, res) => {
    try {
        const cities = await getCached("cities", async () => {
            const data = await fetchNLT("cities?withHotels=true");
            if (!Array.isArray(data.cities)) throw new ProviderError("Liste des destinations non exploitable.");
            return data.cities.filter(c => validId(c?.id) && publicText(c.name)).map(city => ({
                id: String(city.id), name: publicText(city.name),
                hotelCount: Math.max(0, Math.trunc(Number(city.hotelCount) || 0))
            })).sort((a, b) => a.name.localeCompare(b.name, "fr"));
        });
        res.json({ success:true, demo:false, total:cities.length, cities });
    } catch (error) { fail(res, error); }
});

router.get("/hotels/by-city", async (req, res) => {
    try {
        if (!validId(req.query.cityId)) return res.status(400).json({ success:false, message:"Destination invalide." });
        const cityId = String(req.query.cityId);
        const hotels = await getCached("city-" + cityId, async () => {
            const data = await fetchNLT(`by-city?cityId=${encodeURIComponent(cityId)}`);
            if (!Array.isArray(data.hotels)) throw new ProviderError("Liste des hôtels non exploitable.");
            return data.hotels.filter(h => validId(h?.externalHotelId) && publicText(h.name)).map(hotel => ({
                id: String(hotel.externalHotelId), name: publicText(hotel.name),
                starRating: Math.max(0, Math.min(5, Math.trunc(Number(hotel.starRating) || 0))),
                cityName: publicText(hotel.cityName),
                photo: getHotelPhotos(hotel)[0] || null
            })).sort((a,b) => a.name.localeCompare(b.name, "fr"));
        });
        res.json({ success:true, demo:false, total:hotels.length, hotels });
    } catch (error) { fail(res, error); }
});

router.post("/hotels/search", async (req, res) => {
    const { cityId, hotels, checkIn, checkOut, rooms } = req.body || {};
    const todayInTunisia = new Intl.DateTimeFormat("en-CA", {
        timeZone:"Africa/Tunis", year:"numeric", month:"2-digit", day:"2-digit"
    }).formatToParts(new Date()).reduce((acc, p) => ({ ...acc, [p.type]:p.value }), {});
    const today = `${todayInTunisia.year}-${todayInTunisia.month}-${todayInTunisia.day}`;

    if (!validId(cityId) || !Array.isArray(hotels) || hotels.length !== 1 || !validId(hotels[0]) ||
        !validDate(checkIn) || !validDate(checkOut) || checkIn < today ||
        checkOut <= checkIn || !validRooms(rooms)) {
        return res.status(400).json({ success:false, message:"Critères de séjour invalides. Vérifiez les dates et les voyageurs." });
    }

    // Protection locale : une recherche à la fois, au minimum 2 secondes entre recherches.
    if (searchBusy || Date.now() - lastSearch < 2000) {
        return res.status(429).json({ success:false, message:"Une recherche est déjà en cours. Veuillez patienter." });
    }

    searchBusy = true;
    lastSearch = Date.now();
    try {
        const payload = {
            cityId: String(cityId), hotels: [Number(hotels[0])], checkIn, checkOut,
            currency:"TND", lang:"fr", onlyAvailable:false,
            rooms: rooms.map((room, index) => ({
                roomNumber:index+1, adults:room.adults, children:room.children,
                childrenAges:room.childrenAges
            }))
        };
        const data = await fetchNLT("search", payload);
        if (!Array.isArray(data.hotels)) throw new ProviderError("Réponse des offres non exploitable.");
        const result = data.hotels.find(item => String(item.hotel?.externalId) === String(hotels[0]));
        if (!result) {
            return res.status(404).json({ success:false, message:"Aucun tarif retourné pour cette recherche." });
        }
        const hotel = result.hotel, availability = result.availability;
        const offers = (Array.isArray(availability?.rooms) ? availability.rooms : [])
            .filter(room => room?.Available === true && room.StopReservation !== true &&
                room.Price?.Amount != null && Number.isFinite(Number(room.Price.Amount)) &&
                Number(room.Price.Amount) > 0 && (room.Price.Currency || availability.currency) === "TND")
            .map(room => ({
                room: publicText(room.Name),
                boarding: publicText(room.Price.BoardingName),
                price: Number(room.Price.Amount),
                onRequest: Boolean(room.OnRequest),
                // Aucun champ de réduction publique confirmé dans les réponses fournies.
                // Ne jamais calculer cette valeur à partir des tarifs internes/fournisseurs.
                discountPercent: null
            }));
        // Conserver la fiche hôtel même si aucune offre n'est disponible.
        const rating = Number(hotel.tripadvisorRating);
        res.json({
            success:true, demo:false, currency:"TND", checkedAt:new Date().toISOString(),
            hotel: {
                id:String(hotel.externalId), name:publicText(hotel.name),
                city:publicText(hotel.city?.name),
                starRating:Math.max(0,Math.min(5,Math.trunc(Number(hotel.starRating)||0))),
                description:publicText(hotel.description, 6000),
                address:publicText(hotel.address),
                latitude:coordinate(hotel.latitude, 90),
                longitude:coordinate(hotel.longitude, 180),
                // Ces champs sont vides s'ils ne sont pas communiqués par le fournisseur.
                phone:publicText(hotel.phone, 100),
                email:publicText(hotel.email, 200),
                rating:Number.isFinite(rating) && rating > 0 && rating <= 5 ? rating : null,
                reviewCount:Math.max(0,Math.trunc(Number(hotel.tripadvisorReviewCount)||0)),
                photos:getHotelPhotos(hotel),
                tags:Array.isArray(hotel.tags) ? hotel.tags.map(t=>publicText(t?.title,150)).filter(Boolean).slice(0,20) : []
            },
            cheapestPrice:offers.length ? Math.min(...offers.map(offer=>offer.price)) : null,
            offers
        });
    } catch (error) { fail(res, error); }
    finally { searchBusy = false; }
});

module.exports = router;
