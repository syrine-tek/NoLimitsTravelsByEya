/* No Limits Travels by Eya — version 4.2 : réservation WhatsApp au 24 063 569 */
(() => {
    "use strict";

    const isLocal = ["localhost", "127.0.0.1"].includes(location.hostname);
    // Live Server (5500) : backend sur 3001. Node/Render : API même origine.
    const API_URL = (isLocal && location.port === "5500") || location.protocol === "file:"
        ? "http://127.0.0.1:3001/api"
        : "/api";
    const WHATSAPP_NUMBER = "21624063569";

    const $ = id => document.getElementById(id);
    const ui = {
        mode: $("modeNotice"), destination: $("destination"), hotel: $("hotelSelect"),
        checkIn: $("checkIn"), checkOut: $("checkOut"), roomCount: $("roomCount"),
        rooms: $("roomsContainer"), form: $("offerForm"), search: $("searchBtn"),
        hotelDetails: $("hotelDetails"), offerStatus: $("offerStatus"),
        quote: $("quoteFallback"), offerFilters: $("offerFilters"),
        maxPrice: $("maxPrice"), boarding: $("boardingFilter"), sort: $("priceSort"),
        promoBox: $("promotionFilterBox"), promo: $("promotionOnly"),
        offers: $("offersGrid"), name: $("hotelNameFilter"), stars: $("starFilter"),
        hotelSort: $("hotelSort"), hotels: $("hotelsGrid"), hotelStatus: $("hotelStatus"),
        count: $("resultsCount"), dialog: $("reservationDialog"),
        reservationForm: $("reservationForm"), summary: $("reservationSummary"),
        client: $("clientName"), notes: $("clientNotes"), photoDialog: $("photoDialog"),
        largePhoto: $("largePhoto"), tag: $("hotelTagFilter"),
        travellersPicker: $("travellersPicker"), travellersSummary: $("travellersSummary"),
        applyTravellers: $("applyTravellers"), heroStatus: $("heroSearchStatus")
    };

    // Les anciens éléments facultatifs peuvent avoir été retirés du HTML.
    const optional = new Set(["mode", "offerFilters", "maxPrice", "boarding", "sort", "promoBox", "promo"]);
    const missing = Object.entries(ui).filter(([key, el]) => !el && !optional.has(key));
    if (missing.length) {
        const message = "Page hôtels incomplète : " + missing.map(([key]) => key).join(", ");
        console.error(message);
        const status = ui.hotelStatus || ui.mode || document.createElement("p");
        status.textContent = message;
        status.hidden = false;
        if (!status.isConnected) document.body.prepend(status);
        return;
    }

    let demoMode = true;
    let allHotels = [];
    let activeOffers = null;
    let activePayload = null;
    let hotelSeq = 0;
    let offerSeq = 0;
    let hotelController = null;
    let offerController = null;
    let currentReservation = null;
    let fallbackReservation = null;
    let searching = false;
    let initialCity = true;
    let cities = [];
    const flashHeading = $("flashHeading");
    let detailMode = false;
    const hotelPhotos = new Map();
    const hotelDetailsCache = new Map();

    function element(tag, text, className) {
        const item = document.createElement(tag);
        if (text != null) item.textContent = String(text);
        if (className) item.className = className;
        return item;
    }

    function setStatus(target, message = "", error = false) {
        if (!target) return;
        target.textContent = message;
        target.classList.toggle("error", error);
        if (target === ui.mode) target.hidden = !message;
    }

    function normalize(value) {
        return String(value || "").normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
    }

    function stars(value) {
        const n = Math.max(0, Math.min(5, Math.trunc(Number(value) || 0)));
        return n ? "★".repeat(n) : "Non classé";
    }

    function displayPrice(price) {
        return new Intl.NumberFormat("fr-TN", { maximumFractionDigits: 3 })
            .format(Number(price)) + " DT";
    }

    // Affichage des offres en dinars tunisiens, avec trois décimales.
    // Ne modifie jamais le montant numérique retourné par l'API.
    function displayOfferPrice(price) {
        if (price == null || String(price).trim() === "" ||
            !Number.isFinite(Number(price))) return "—";
        return new Intl.NumberFormat("fr-TN", {
            minimumFractionDigits: 3,
            maximumFractionDigits: 3,
            useGrouping: true
        }).format(Number(price)) + " DT";
    }

    function renderOfferPrice(target, price) {
        const formatted = displayOfferPrice(price);
        if (formatted === "—") {
            target.textContent = formatted;
            return;
        }
        target.replaceChildren(
            element("span", formatted.slice(0, -3), "offer-price-amount"),
            element("span", " DT", "offer-price-currency")
        );
    }

    function localDate(date = new Date()) {
        const y = date.getFullYear(), m = String(date.getMonth() + 1).padStart(2, "0");
        const d = String(date.getDate()).padStart(2, "0");
        return `${y}-${m}-${d}`;
    }

    function nextDay(date) {
        const d = new Date(date + "T00:00:00Z");
        d.setUTCDate(d.getUTCDate() + 1);
        return d.toISOString().slice(0, 10);
    }

    function formatDate(date) {
        return date.split("-").reverse().join("/");
    }

    function nights(payload) {
        return Math.round((new Date(payload.checkOut) - new Date(payload.checkIn)) / 86400000);
    }

    function setDates(demo) {
        ui.checkIn.min = demo ? "" : localDate();
        ui.checkIn.value = demo ? "2026-12-31" : localDate();
        ui.checkOut.min = nextDay(ui.checkIn.value);
        ui.checkOut.value = ui.checkOut.min;
    }

    async function getJSON(path, options = {}) {
        const { signal, timeout = 20000, ...rest } = options;
        const controller = new AbortController();
        const abort = () => controller.abort();
        if (signal?.aborted) controller.abort();
        else signal?.addEventListener("abort", abort, { once: true });
        const timer = setTimeout(abort, timeout);
        try {
            const response = await fetch(API_URL + path, { ...rest, signal: controller.signal });
            const data = await response.json().catch(() => null);
            if (!response.ok || data?.success !== true) {
                throw new Error(data?.message || `Erreur du serveur (${response.status}).`);
            }
            return data;
        } catch (error) {
            if (signal?.aborted) throw error;
            if (error.name === "AbortError") throw new Error("La recherche a pris trop de temps. Réessayez plus tard.");
            if (error instanceof TypeError) throw new Error("Backend inaccessible. Vérifiez que Node.js tourne sur le port 3001.");
            throw error;
        } finally {
            clearTimeout(timer);
            signal?.removeEventListener("abort", abort);
        }
    }

    function updateSearchButton() {
        ui.search.disabled = searching || !ui.destination.value || ui.hotel.disabled;
        ui.search.textContent = searching ? "Recherche…" : "Rechercher";
    }

    function icon(name) {
        const item = element("span", null, "nlt-icon nlt-icon-" + name);
        item.setAttribute("aria-hidden", "true");
        return item;
    }

    function setHeroStatus(message = "", isError = false) {
        ui.heroStatus.textContent = message;
        ui.heroStatus.hidden = !message;
        ui.heroStatus.classList.toggle("error", isError);
    }

    function clearOffers() {
        offerSeq++;
        offerController?.abort();
        offerController = null;
        searching = false;
        activeOffers = null;
        activePayload = null;
        fallbackReservation = null;
        ui.hotelDetails.replaceChildren();
        ui.offers.replaceChildren();
        if (ui.offerFilters) ui.offerFilters.hidden = true;
        if (ui.promoBox) ui.promoBox.hidden = true;
        ui.quote.hidden = true;
        setStatus(ui.offerStatus);
        updateSearchButton();
    }

    // Le catalogue est seulement masqué : il reste disponible au retour.
    const catalogueParts = [
        ui.count.closest(".hotel-results-header"),
        ui.name.closest(".catalogue-tools"),
        ui.hotelStatus,
        ui.hotels
    ].filter(Boolean);

    const backToCatalogue = element("button", "← Retour aux hôtels", "button hotel-back-button");
    backToCatalogue.type = "button";
    backToCatalogue.id = "backToCatalogue";
    backToCatalogue.hidden = true;
    ui.hotelDetails.before(backToCatalogue);
    ui.offers.classList.add("offer-picker-layout");

    function setDetailMode(enabled) {
        detailMode = Boolean(enabled);
        for (const part of catalogueParts) part.hidden = detailMode;
        if (flashHeading) flashHeading.hidden = detailMode || Boolean(ui.destination.value);
        backToCatalogue.hidden = !detailMode;
    }

    backToCatalogue.addEventListener("click", () => {
        ui.hotel.value = "";
        clearOffers();
        setDetailMode(false);
        renderCatalogue();
        ui.hotels.scrollIntoView({ behavior: "smooth", block: "start" });
    });

    function selectNumber(id, min, max, selected) {
        const select = element("select");
        select.id = id;
        for (let n = min; n <= max; n++) select.add(new Option(String(n), String(n)));
        select.value = String(selected);
        return select;
    }

    function field(label, input) {
        const wrapper = element("div", null, "hotel-field");
        const caption = element("label", label);
        caption.htmlFor = input.id;
        wrapper.append(caption, input);
        return wrapper;
    }

    function getRooms() {
        return [...ui.rooms.querySelectorAll(".room-block")].map((room, index) => ({
            roomNumber: index + 1,
            adults: Number(room.querySelector(".adults").value),
            children: Number(room.querySelector(".children").value),
            childrenAges: [...room.querySelectorAll(".child-age")].map(el =>
                el.value === "" ? null : Number(el.value))
        }));
    }

    function renderChildAges(room, roomNumber, count, previous = []) {
        const container = room.querySelector(".children-ages");
        container.replaceChildren();
        for (let i = 0; i < count; i++) {
            const input = element("input");
            input.className = "child-age";
            input.id = `child-${roomNumber}-${i+1}`;
            input.type = "number";
            input.min = "0";
            input.max = "17";
            input.step = "1";
            input.required = true;
            input.placeholder = "Âge";
            if (previous[i] != null) input.value = previous[i];
            container.appendChild(field(`Âge de l'enfant ${i+1}`, input));
        }
    }

    function updateTravellersSummary() {
        const rooms = getRooms();
        ui.travellersSummary.textContent = `${rooms.length} chambre${rooms.length === 1 ? "" : "s"} · ${occupantsLabel({ rooms })}`;
    }

    // Une borne technique évite de créer un nombre excessif de champs.
    const MAX_ROOMS = 100;

    function validRoomCount(input) {
        const value = Number(input.value);
        return Number.isSafeInteger(value) && value >= 1 && value <= MAX_ROOMS &&
            input.checkValidity() ? value : 0;
    }

    function commitRoomCountOnEnter(input) {
        input.addEventListener("keydown", event => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            input.blur();
        });
    }

    function createRoomCountInput(id, value, className = "") {
        const input = element("input", null, className);
        input.type = "number";
        input.id = id;
        input.min = "1";
        input.max = String(MAX_ROOMS);
        input.step = "1";
        input.inputMode = "numeric";
        input.required = true;
        input.value = String(value);
        commitRoomCountOnEnter(input);
        return input;
    }

    function generateRooms() {
        const count = validRoomCount(ui.roomCount);
        if (!count) return;
        const previous = getRooms();
        if (previous.length === count) {
            updateTravellersSummary();
            return;
        }
        ui.rooms.replaceChildren();
        for (let i = 1; i <= count; i++) {
            const saved = previous[i-1] || { adults: 2, children: 0, childrenAges: [] };
            const room = element("div", null, "room-block");
            room.appendChild(element("h3", `Chambre ${i}`));
            const controls = element("div", null, "offer-fields");
            const adults = selectNumber(`adults-${i}`, 1, 4, saved.adults);
            adults.className = "adults";
            const children = selectNumber(`children-${i}`, 0, 3, saved.children);
            children.className = "children";
            controls.append(field("Adultes", adults), field("Enfants", children));
            const ages = element("div", null, "children-ages offer-fields");
            room.append(controls, ages);
            renderChildAges(room, i, saved.children, saved.childrenAges);
            children.addEventListener("change", () => {
                const prev = [...ages.querySelectorAll("input")].map(x => x.value === "" ? null : Number(x.value));
                renderChildAges(room, i, Number(children.value), prev);
                updateTravellersSummary();
            });
            ui.rooms.appendChild(room);
        }
        updateTravellersSummary();
    }

    async function loadCities() {
        if (location.protocol === "file:") {
            setStatus(ui.mode || ui.hotelStatus, "Ouvrez la page avec Node.js (port 3001) ou Live Server (port 5500), pas depuis un fichier local.", true);
            return;
        }
        try {
            const data = await getJSON("/cities");
            demoMode = data.demo !== false;
            ui.mode?.classList.toggle("demo", demoMode);
            setStatus(ui.mode, demoMode ? "Mode démonstration : tarifs de test, non garantis." : "");
            setDates(demoMode);
            ui.destination.replaceChildren(new Option("Choisir une destination", ""));
            for (const city of data.cities || []) {
                ui.destination.add(new Option(`${city.name} (${city.hotelCount || 0} hôtels)`, String(city.id)));
            }
            cities = array(data.cities);
            ui.destination.disabled = false;
            // Aucune destination imposée : proposer les ventes flash à l'ouverture.
            ui.destination.value = "";
            await loadHotels("");
        } catch (error) {
            setStatus(ui.mode, error.message, true);
            setStatus(ui.hotelStatus, "Impossible de charger les destinations : " + error.message, true);
        }
    }
    // Les identifiants externes provenant du même catalogue sont prioritaires.
    // Les noms et villes sont également contrôlés pour éviter les mauvaises photos.
    function hotelNameKey(value) {
        return normalize(value).replace(/\([^)]*\)/g, " ")
            .replace(/[^\p{L}\p{N}]+/gu, " ").trim()
            .split(/\s+/).filter(word => word && word !== "hotel" && word !== "hotels")
            .sort().join(" ");
    }

    function sameHotel(hotel, stored) {
        if (!stored || String(hotel.id) !== String(stored.id)) return false;
        const name = hotelNameKey(hotel.name);
        if (!name || name !== hotelNameKey(stored.name)) return false;
        const city1 = normalize(hotel.cityName || hotel.city);
        const city2 = normalize(stored.cityName || stored.city);
        return !city1 || !city2 || city1 === city2;
    }

    function array(value) { return Array.isArray(value) ? value : []; }

    function mergeCatalogueDetails(hotel, catalogue) {
        if (!catalogue) return hotel;
        const photos = [...new Set([
            hotel.photo, ...array(hotel.photos), catalogue.photo, ...array(catalogue.photos)
        ].filter(validImage))];
        const tags = [...new Set([
            ...array(hotel.tags), ...array(hotel.amenities),
            ...array(catalogue.tags), ...array(catalogue.amenities)
        ].filter(tag => typeof tag === "string" && tag.trim()))];
        const city = hotel.city || hotel.cityName || catalogue.city || catalogue.cityName || "";
        return {
            ...hotel,
            photo: photos[0] || null,
            photos,
            address: hotel.address || catalogue.address || "",
            country: hotel.country || catalogue.country || "",
            description: hotel.description || catalogue.description || "",
            description_en: hotel.description_en || hotel.translations?.en?.description || catalogue.description_en || catalogue.translations?.en?.description || "",
            description_ar: hotel.description_ar || hotel.translations?.ar?.description || catalogue.description_ar || catalogue.translations?.ar?.description || "",
            rooms: array(hotel.rooms).length ? hotel.rooms : array(catalogue.rooms),
            amenities: [...new Set([...array(hotel.amenities), ...array(catalogue.amenities)])],
            catalogueRate: catalogue.catalogueRate || {
                price: catalogue.price,
                priceBasis: catalogue.priceBasis,
                observedAt: catalogue.observedAt
            },
            city,
            cityName: hotel.cityName || catalogue.cityName || city,
            starRating: hotel.starRating ?? catalogue.starRating,
            tags,
            catalogueOffers: Array.isArray(catalogue.catalogueOffers)
                ? catalogue.catalogueOffers : array(hotel.catalogueOffers)
        };
    }

    function validCatalogueOffer(offer) {
        if (!offer || !Number.isFinite(Number(offer.price)) || Number(offer.price) <= 0) return false;
        const today = localDate();
        const observed = Date.parse(offer.observedAt);
        const age = Date.now() - observed;
        const isDate = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
            && Number.isFinite(Date.parse(value));
        return Number.isFinite(observed) && age >= 0 && age <= 24 * 60 * 60 * 1000
            && isDate(offer.checkIn) && isDate(offer.checkOut)
            && offer.checkIn >= today && offer.checkOut > offer.checkIn
            && (!offer.bookingValidUntil || (isDate(offer.bookingValidUntil) && offer.bookingValidUntil >= today));
    }

    async function enrichHotelsFromSupabase(hotels, signal) {
        try {
            const [catalogue, promotions] = await Promise.all([
                getJSON("/catalogue/hotels", { signal, timeout: 10000 }),
                getJSON("/catalogue/offers", { signal, timeout: 10000 }).catch(() => ({ offers: [] }))
            ]);
            const storedHotels = new Map(array(catalogue.hotels).map(hotel => [String(hotel.id), hotel]));
            const offersByHotel = new Map();
            for (const offer of array(promotions.offers)) {
                if (!validCatalogueOffer(offer)) continue;
                const id = String(offer.hotelId);
                if (!offersByHotel.has(id)) offersByHotel.set(id, []);
                offersByHotel.get(id).push(offer);
            }
            return hotels.map(hotel => {
                const stored = storedHotels.get(String(hotel.id));
                if (!sameHotel(hotel, stored)) return hotel;
                return mergeCatalogueDetails(hotel, {
                    ...stored,
                    catalogueOffers: offersByHotel.get(String(hotel.id)) || []
                });
            });
        } catch (error) {
            if (!signal?.aborted) console.warn("Catalogue Supabase indisponible :", error.message);
            return hotels; // Ne pas bloquer la recherche existante.
        }
    }

    function createCatalogueOffer(hotel) {
        const offer = array(hotel.catalogueOffers).find(validCatalogueOffer);
        if (!offer || demoMode) return null;
        const box = element("div", null, "catalogue-promo");
        const basis = offer.priceBasis === "per_night" ? " / nuit" : offer.priceBasis === "per_stay" ? " / séjour" : "";
        const discount = Number(offer.discountPercent);
        if (Number.isFinite(discount) && discount > 0 && discount <= 100) {
            box.append(element("span", `-${discount}%`, "catalogue-promo-badge"));
        }
        box.append(
            element("strong", "Offre collectée"),
            element("div", displayPrice(offer.price) + basis, "catalogue-promo-price"),
            element("p", `Du ${formatDate(offer.checkIn)} au ${formatDate(offer.checkOut)}`),
            element("p", `${offer.adults ?? "?"} adulte(s) · ${offer.children ?? "?"} enfant(s) · ${offer.rooms ?? "?"} chambre(s)`),
            element("small", "Tarif indicatif, disponibilité à confirmer." + (!basis ? " Base du tarif non précisée." : ""))
        );
        return box;
    }

    function hotelTagValues(hotel) {
        return [...new Set([...array(hotel.tags), ...array(hotel.amenities)]
            .map(value => cardText(value, 80))
            .filter(value => value && !/vente flash|promotion|offre speciale|derniere minute|reduction/.test(normalize(value))))];
    }

    function matchesTag(hotel) {
        return !ui.tag.value || hotelTagValues(hotel).some(tag => normalize(tag) === ui.tag.value);
    }

    function refreshTagOptions() {
        const current = ui.tag.value;
        const values = new Map();
        for (const hotel of allHotels) {
            for (const tag of hotelTagValues(hotel)) {
                if (!values.has(normalize(tag))) values.set(normalize(tag), tag);
            }
        }
        ui.tag.replaceChildren(new Option("Tous les équipements", ""));
        for (const [key, label] of [...values.entries()].sort((a, b) => a[1].localeCompare(b[1], "fr"))) {
            ui.tag.add(new Option(label, key));
        }
        ui.tag.value = values.has(current) ? current : "";
        ui.tag.disabled = !values.size;
    }

    function refreshHotelOptions() {
        const current = ui.hotel.value;
        const hotels = allHotels.filter(matchesTag);
        ui.hotel.replaceChildren(new Option("Tous les hôtels", ""));
        for (const hotel of hotels) ui.hotel.add(new Option(hotel.name, String(hotel.id)));
        ui.hotel.value = hotels.some(hotel => String(hotel.id) === current) ? current : "";
    }

    async function loadHotels(cityId) {
        const seq = ++hotelSeq;
        hotelController?.abort();
        hotelController = new AbortController();
        clearOffers();
        setDetailMode(false);
        ui.hotel.disabled = true;
        ui.hotel.replaceChildren(new Option("Tous les hôtels", ""));
        ui.tag.replaceChildren(new Option("Tous les équipements", ""));
        ui.tag.disabled = true;
        allHotels = [];
        ui.hotels.replaceChildren();
        setHeroStatus();
        renderCatalogue();
        setStatus(ui.hotelStatus, cityId ? "Chargement des hôtels…" : "Chargement des ventes flash…");
        updateSearchButton();
        if (!cityId) {
            await loadFlashHotels(seq, hotelController.signal);
            return;
        }

        try {
            const data = await getJSON("/hotels/by-city?cityId=" + encodeURIComponent(cityId), { signal: hotelController.signal });
            if (seq !== hotelSeq) return;
            const liveHotels = array(data.hotels);
            // Le rendu de base apparaît immédiatement ; les photos suivent.
            allHotels = liveHotels;

            refreshTagOptions();
            refreshHotelOptions();
            if (demoMode && initialCity && cityId === "34" && allHotels.some(h => String(h.id) === "396")) {
                ui.hotel.value = "396";
            }
            initialCity = false;
            ui.hotel.disabled = false;
            setStatus(ui.hotelStatus, allHotels.length ? "" : "Aucun hôtel dans cette destination.");
            renderCatalogue();
            updateSearchButton();
            if (liveHotels.length) {
                const enriched = await enrichHotelsFromSupabase(liveHotels, hotelController.signal);
                if (seq !== hotelSeq) return;
                allHotels = enriched;
                refreshTagOptions();
                refreshHotelOptions();
                renderCatalogue();
                if (detailMode && selectedHotel()) {
                    if (activeOffers) {
                        activeOffers.hotel = mergeCatalogueDetails(activeOffers.hotel, selectedHotel());
                    }
                    showSelectedHotel();
                }
            }
        } catch (error) {
            if (seq !== hotelSeq) return;
            setStatus(ui.hotelStatus, error.message, true);
            setHeroStatus(error.message, true);
        } finally {
            if (seq === hotelSeq) updateSearchButton();
        }
    }

    function validImage(value) {
        if (typeof value !== "string") return false;
        try {
            const url = new URL(value);
            return url.protocol === "https:" && !url.username && !url.password && !url.search &&
                ["admin.mygo.co", "www.nolimitstravels.tn", "nolimitstravels.tn"].includes(url.hostname);
        } catch { return false; }
    }

    // Les cartes reposent sur les données du catalogue déjà chargé.
    function cardText(value, max = 200) {
        if (typeof value !== "string") return "";
        const text = value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
        if (text.length <= max) return text;
        const cut = text.slice(0, max);
        const lastSpace = cut.lastIndexOf(" ");
        return (lastSpace > max * .7 ? cut.slice(0, lastSpace) : cut).trimEnd() + "…";
    }

    function cardDescription(hotel) {
        const supplied = cardText(hotel.description, 260);
        if (supplied) return supplied;
        const city = cardText(hotel.cityName || hotel.city, 80);
        const address = cardText(hotel.address, 125);
        const n = Number(hotel.starRating);
        const parts = [];
        if (Number.isInteger(n) && n >= 1 && n <= 5) {
            parts.push(`Hôtel classé ${n} étoile${n === 1 ? "" : "s"}${city ? " à " + city : ""}.`);
        } else if (city) {
            parts.push(`Établissement situé à ${city}.`);
        }
        const features = cardFeatures(hotel).slice(0, 3);
        if (features.length) parts.push("Équipements et informations relevés : " + features.join(", ") + ".");
        if (address && !features.length) parts.push("Adresse : " + address);
        return cardText(parts.join(" "), 260) || "Description de l’hôtel à confirmer.";
    }

    function descriptionElement(hotel, isCard = false) {
        const paragraph = element("p", isCard ? cardDescription(hotel) : hotel.description, isCard ? "hotel-card-description" : "hotel-description");
        if (hotel.description) {
            paragraph.setAttribute("data-nlt-description", "");
            for (const locale of ["en", "ar"]) {
                const translated = hotel["description_" + locale] || hotel.translations?.[locale]?.description;
                if (typeof translated === "string" && translated.trim()) {
                    paragraph.setAttribute("data-nlt-" + locale, isCard ? cardText(translated, 260) : translated);
                }
            }
        }
        return paragraph;
    }

    function cardFeatures(hotel) {
        // Équipements / indications recueillis ; pas de badge publicitaire ni de service inventé.
        const allowed = /piscine|plage|toboggan|aquapark|spa|hammam|thalasso|wifi|wi-fi|restaurant|parking|animation|club enfant|mini.club|fitness|pieds dans l.eau|burkini|accessibilit|climatisation|jardin|tennis|golf/;
        const seen = new Set();
        return [...array(hotel.amenities), ...array(hotel.tags)]
            .map(value => cardText(value, 70))
            .filter(value => {
                const key = normalize(value);
                if (!key || !allowed.test(key) || seen.has(key)) return false;
                seen.add(key);
                return true;
            }).slice(0, 4);
    }

    function priceBasisLabel(basis) {
        return basis === "per_night" ? " / nuit" :
            basis === "per_stay" ? " / séjour" : "";
    }

    function freshCatalogueRate(rate) {
        if (!rate || rate.price == null || !Number.isFinite(Number(rate.price)) || Number(rate.price) <= 0) return false;
        const age = Date.now() - Date.parse(rate.observedAt);
        return Number.isFinite(age) && age >= 0 && age <= 24 * 60 * 60 * 1000;
    }

    function createCardPrice(hotel) {
        const box = element("div", null, "hotel-card-price");
        const offer = !demoMode && array(hotel.catalogueOffers).find(validCatalogueOffer);
        const rate = !demoMode && freshCatalogueRate(hotel.catalogueRate) ? hotel.catalogueRate : null;
        const source = offer || rate;
        if (!source) {
            box.append(
                element("span", "Tarif", "hotel-card-price-label"),
                element("strong", "Sur demande", "hotel-card-price-value"),
                element("small", "Sélectionnez vos dates pour consulter les tarifs.")
            );
            return box;
        }
        const basis = priceBasisLabel(source.priceBasis);
        const amount = element("div", null, "hotel-card-price-amount");
        amount.append(element("strong", displayPrice(source.price), "hotel-card-price-value"));
        if (basis) amount.append(element("span", basis, "hotel-card-price-basis"));
        box.append(
            element("span", offer ? "Tarif repéré" : "Tarif catalogue", "hotel-card-price-label"),
            amount
        );
        if (offer) {
            box.append(element("small", `Du ${formatDate(offer.checkIn)} au ${formatDate(offer.checkOut)}`));
            const occupancy = [
                offer.adults != null ? `${offer.adults} adulte(s)` : "",
                offer.children != null ? `${offer.children} enfant(s)` : "",
                offer.rooms != null ? `${offer.rooms} chambre(s)` : ""
            ].filter(Boolean).join(" · ");
            if (occupancy) box.append(element("small", occupancy));
        } else {
            const observed = new Intl.DateTimeFormat("fr-TN", { dateStyle: "short" }).format(new Date(rate.observedAt));
            box.append(element("small", "Relevé le " + observed));
        }
        box.append(element("small", "Tarif indicatif, disponibilité à confirmer." + (basis ? "" : " Base du tarif non précisée.")));
        return box;
    }

    function hotelPreview(hotel) {
        const cached = hotelDetailsCache.get(String(hotel.id));
        return cached && sameHotel(hotel, cached) ? mergeCatalogueDetails(cached, hotel) : hotel;
    }

    function hotelDisplayName(name) {
        const full = String(name || "Hôtel");
        const match = full.match(/\s*\(([^()]*(?:couples|familles)[^()]*)\)\s*$/i);
        return match ? { name: full.slice(0, match.index).trim(), policy: match[1].trim() } : { name: full, policy: "" };
    }

    function imageChoices(hotel) {
        return [...new Set([hotel.photo, ...array(hotel.photos), hotelPhotos.get(String(hotel.id))].filter(validImage))];
    }

    function featureIcon(value) {
        const text = normalize(value);
        if (/piscine|plage|toboggan|aquapark|eau/.test(text)) return "water";
        if (/spa|hammam|thalasso/.test(text)) return "spark";
        if (/wi-fi|wifi/.test(text)) return "wifi";
        if (/restaurant/.test(text)) return "food";
        if (/parking/.test(text)) return "parking";
        if (/club|animation|enfant|famille/.test(text)) return "users";
        return "check";
    }

    function createCardMedia(hotel) {
        const media = element("div", null, "hotel-card-media");
        const choices = imageChoices(hotel);
        const fallback = element("div", null, "hotel-placeholder");
        fallback.append(icon("hotel"), element("span", "Photo non disponible"));
        let index = 0;
        const broken = new Set();
        if (choices.length) {
            const imageButton = element("button", null, "nlt-card-image-button");
            imageButton.type = "button";
            imageButton.setAttribute("aria-label", "Agrandir la photo de " + hotel.name);
            const image = element("img");
            image.alt = hotel.name;
            image.loading = "lazy";
            image.decoding = "async";
            imageButton.append(image);
            media.append(imageButton);
            const counter = element("span", null, "nlt-image-count");
            const controls = element("div", null, "nlt-image-controls");
            function showPhoto(nextIndex) {
                const available = choices.map((_, i) => i).filter(i => !broken.has(i));
                if (!available.length) {
                    imageButton.replaceWith(fallback);
                    controls.hidden = true;
                    return;
                }
                index = available.includes(nextIndex) ? nextIndex : available[0];
                counter.textContent = `${available.indexOf(index) + 1} / ${available.length}`;
                controls.hidden = available.length < 2;
                image.src = choices[index];
            }
            function move(step) {
                const available = choices.map((_, i) => i).filter(i => !broken.has(i));
                if (available.length < 2) return;
                const position = available.indexOf(index);
                showPhoto(available[(position + step + available.length) % available.length]);
            }
            image.addEventListener("error", () => {
                broken.add(index);
                showPhoto(index);
            });
            for (const [label, step, symbol] of [["Photo précédente", -1, "‹"], ["Photo suivante", 1, "›"]]) {
                const btn = element("button", symbol, "nlt-image-nav");
                btn.type = "button";
                btn.setAttribute("aria-label", label + " de " + hotel.name);
                btn.addEventListener("click", () => move(step));
                controls.append(btn);
            }
            controls.insertBefore(counter, controls.children[1]);
            media.append(controls);
            imageButton.addEventListener("click", () => {
                if (broken.has(index)) return;
                ui.largePhoto.src = choices[index];
                ui.largePhoto.alt = hotel.name;
                ui.photoDialog.showModal();
            });
            showPhoto(0);
        } else media.append(fallback);
        const category = Number(hotel.starRating);
        if (Number.isInteger(category) && category >= 1 && category <= 5) {
            const badge = element("span", stars(category), "hotel-card-category");
            badge.setAttribute("aria-label", category + " étoile(s)");
            media.append(badge);
        }
        return media;
    }

    // Les promotions d'accueil proviennent exclusivement du catalogue synchronisé.
    // On conserve la règle de fraîcheur et les contrôles de dates du site existant.
    async function loadFlashHotels(seq, signal) {
        if (demoMode) {
            setStatus(ui.hotelStatus, "Les ventes flash sont indisponibles en mode démonstration.");
            return;
        }
        try {
            const [catalogue, promotions] = await Promise.all([
                getJSON("/catalogue/hotels", { signal }),
                getJSON("/catalogue/offers", { signal })
            ]);
            if (signal.aborted || seq !== hotelSeq || ui.destination.value) return;
            const byId = new Map(array(catalogue.hotels).map(hotel => [String(hotel.id), hotel]));
            const flash = new Map();
            for (const offer of array(promotions.offers)) {
                if (normalize(offer.tag).replace(/\s+/g, " ") !== "vente flash" || !validCatalogueOffer(offer)) continue;
                const id = String(offer.hotelId);
                const hotel = byId.get(id);
                if (!hotel || !hotel.name) continue;
                if (offer.hotelName && hotelNameKey(offer.hotelName) !== hotelNameKey(hotel.name)) continue;
                const current = flash.get(id);
                // Une carte par hôtel : privilégier la promotion relevée le plus récemment.
                if (!current || Date.parse(offer.observedAt) > Date.parse(current.offer.observedAt) ||
                    (offer.observedAt === current.offer.observedAt && Number(offer.price) < Number(current.offer.price))) {
                    flash.set(id, { hotel, offer });
                }
            }
            const entries = [...flash.values()].sort((a, b) =>
                a.hotel.name.localeCompare(b.hotel.name, "fr"));
            ui.hotels.replaceChildren(...entries.map(({ hotel, offer }) => createFlashCard(hotel, offer)));
            setStatus(ui.hotelStatus, entries.length ? "" : "Aucune vente flash récente pour le moment. Choisissez une destination pour découvrir les hôtels.");
        } catch (error) {
            if (signal.aborted || seq !== hotelSeq || ui.destination.value) return;
            setStatus(ui.hotelStatus, "Ventes flash temporairement indisponibles. Vous pouvez rechercher un hôtel par destination.", true);
        }
    }

    function flashLine(label, value) {
        const row = element("small", null, "nlt-flash-line");
        row.append(element("span", label), document.createTextNode(" : "), element("b", value));
        return row;
    }

    function createFlashCard(hotel, offer) {
        const card = element("article", null, "hotel-card nlt-flash-card");
        const media = createCardMedia(hotel);
        const badge = element("span", null, "nlt-flash-badge");
        badge.append(element("span", "⚡", "nlt-flash-symbol"), element("span", "Vente flash"));
        const discount = Number(offer.discountPercent);
        if (Number.isFinite(discount) && discount > 0 && discount <= 100) {
            badge.append(element("b", "-" + discount + "%"));
        }
        media.append(badge);
        card.append(media);

        const content = element("div", null, "hotel-card-content");
        const display = hotelDisplayName(hotel.name);
        content.append(element("h3", display.name));
        const place = [hotel.cityName || hotel.city, hotel.country].filter(Boolean).join(", ");
        if (place) {
            const location = element("p", null, "hotel-card-location");
            location.append(icon("pin"), element("span", place));
            content.append(location);
        }
        if (display.policy) {
            const policy = element("p", null, "nlt-card-policy");
            policy.append(icon("users"), element("span", display.policy));
            content.append(policy);
        }

        const price = element("div", null, "hotel-card-price nlt-flash-price");
        const amount = element("div", null, "hotel-card-price-amount");
        amount.append(element("strong", displayPrice(offer.price), "hotel-card-price-value"));
        if (offer.priceBasis === "per_night" || offer.priceBasis === "per_stay") {
            amount.append(element("span", offer.priceBasis === "per_night" ? "/ nuit" : "/ séjour", "hotel-card-price-basis"));
        }
        price.append(element("span", "Tarif repéré", "hotel-card-price-label"), amount,
            flashLine("Arrivée", formatDate(offer.checkIn)), flashLine("Départ", formatDate(offer.checkOut)));
        if (offer.adults != null) price.append(flashLine("Adultes", offer.adults));
        if (offer.children != null) price.append(flashLine("Enfants", offer.children));
        if (offer.rooms != null) price.append(flashLine("Chambres", offer.rooms));
        if (offer.bookingValidUntil) price.append(flashLine("Réservation avant le", formatDate(offer.bookingValidUntil)));
        price.append(element("small", "Tarif indicatif, disponibilité à confirmer."));
        if (!priceBasisLabel(offer.priceBasis)) price.append(element("small", "Base du tarif non précisée."));

        const button = element("button", "Vérifier cette offre", "button button-primary");
        button.type = "button";
        button.append(element("span", "→", "nlt-action-arrow"));
        button.addEventListener("click", () => openFlashHotel(hotel, offer, button));
        const actions = element("div", null, "hotel-card-actions");
        actions.append(button);
        const footer = element("div", null, "hotel-card-footer");
        footer.append(price, actions);
        content.append(footer);
        card.append(content);
        return card;
    }

    async function openFlashHotel(hotel, offer, button) {
        // Ne jamais utiliser un ID de ville inventé ni envoyer le prix collecté
        // comme un tarif de réservation. Le moteur live vérifie le séjour.
        const cityName = normalize(hotel.cityName || hotel.city);
        const city = cities.find(item => normalize(item.name) === cityName);
        if (!city) {
            setHeroStatus("Choisissez la destination de cet hôtel pour vérifier ses tarifs.", true);
            ui.form.scrollIntoView({ behavior: "smooth", block: "start" });
            ($("destinationPickerTrigger") || ui.destination).focus();
            return;
        }
        if (!validCatalogueOffer(offer)) {
            setStatus(ui.hotelStatus, "Cette vente flash doit être actualisée. Choisissez une destination pour vérifier les tarifs.", true);
            return;
        }

        button.disabled = true;
        ui.destination.value = String(city.id);
        ui.name.value = "";
        ui.stars.value = "0";
        // Le clic explicite sur une offre charge ses dates, sans modifier les voyageurs.
        ui.checkIn.value = offer.checkIn;
        ui.checkOut.min = nextDay(offer.checkIn);
        ui.checkOut.value = offer.checkOut;
        const pending = loadHotels(ui.destination.value);
        const seq = hotelSeq;
        await pending;
        if (seq !== hotelSeq || ui.destination.value !== String(city.id)) return;
        const liveHotel = allHotels.find(item => sameHotel(item, hotel));
        if (liveHotel) {
            selectHotel(liveHotel, true);
        } else {
            setHeroStatus("Cet hôtel n’est pas disponible dans la liste actuelle. Choisissez un autre hôtel ou contactez notre agence.", true);
            ui.form.scrollIntoView({ behavior: "smooth", block: "start" });
        }
    }

    function renderCatalogue() {
        if (!ui.destination.value) {
            // Les anciennes cartes de la destination ne doivent jamais rester affichées.
            ui.count.textContent = "";
            return;
        }
        const query = normalize(ui.name.value);
        const min = Number(ui.stars.value);
        const filtered = allHotels.filter(hotel =>
            normalize(hotel.name).includes(query) &&
            (Number(hotel.starRating) || 0) >= min && matchesTag(hotel));
        filtered.sort((a, b) => ui.hotelSort.value === "stars"
            ? (Number(b.starRating) || 0) - (Number(a.starRating) || 0) || a.name.localeCompare(b.name, "fr")
            : a.name.localeCompare(b.name, "fr"));
        ui.count.textContent = `${filtered.length} hôtel(s)`;
        ui.hotels.replaceChildren();

        for (const hotel of filtered) {
            const card = element("article", null, "hotel-card");
            const preview = hotelPreview(hotel);
            card.append(createCardMedia(preview));

            const content = element("div", null, "hotel-card-content");

            const button = element("button", "Voir les détails et les tarifs", "button button-primary");
            button.type = "button";
            button.append(element("span", "→", "nlt-action-arrow"));
            button.addEventListener("click", () => selectHotel(hotel, true));

            // Demande de réservation (sans réservation automatique).
            const bookingButton = element("button", "Demander une réservation", "button whatsapp-booking-btn");
            bookingButton.type = "button";
            bookingButton.prepend(icon("chat"));
            bookingButton.addEventListener("click", () => {
                if (ui.hotel.value !== String(hotel.id)) {
                    ui.hotel.value = String(hotel.id);
                    clearOffers();
                    if (detailMode) showSelectedHotel();
                }

                if (!ui.form.reportValidity()) {
                    ui.form.scrollIntoView({ behavior: "smooth", block: "start" });
                    return;
                }

                if (ui.checkOut.value <= ui.checkIn.value) {
                    ui.form.scrollIntoView({ behavior: "smooth", block: "start" });
                    setStatus(ui.offerStatus, "Vérifiez les dates du séjour.", true);
                    return;
                }

                const payload = {
                    cityId: ui.destination.value,
                    hotels: [Number(hotel.id)],
                    checkIn: ui.checkIn.value,
                    checkOut: ui.checkOut.value,
                    currency: "TND",
                    lang: "fr",
                    rooms: getRooms()
                };

                openReservation(
                    {
                        hotel: preview,
                        demo: demoMode
                    },
                    null,
                    payload
                );
            });

            // Un seul titre et deux actions : les informations arrivent avant les boutons.
            const display = hotelDisplayName(hotel.name);
            content.append(element("h3", display.name));
            const place = [preview.cityName || preview.city, preview.country].filter(Boolean).join(", ");
            if (place) {
                const location = element("p", null, "hotel-card-location");
                location.append(icon("pin"), element("span", place));
                content.append(location);
            }
            if (display.policy) {
                const policy = element("p", null, "nlt-card-policy");
                policy.append(icon("users"), element("span", display.policy));
                content.append(policy);
            }
            content.append(descriptionElement(preview, true));

            const features = cardFeatures(preview);
            if (features.length) {
                const list = element("ul", null, "hotel-card-features");
                list.setAttribute("aria-label", "Informations sur l'hôtel");
                for (const feature of features) {
                    const item = element("li");
                    item.append(icon(featureIcon(feature)), element("span", feature));
                    list.append(item);
                }
                content.append(list);
            }

            const roomTypes = array(preview.rooms).filter(room => typeof room === "string" && room.trim());
            if (roomTypes.length) {
                const rooms = element("p", null, "hotel-card-rooms");
                rooms.append(icon("bed"), element("span", cardText(roomTypes.slice(0, 2).join(" · "), 105)));
                content.append(rooms);
            }
            if (preview.address) {
                const address = element("p", null, "nlt-card-address");
                address.append(icon("pin"), element("span", cardText(preview.address, 115)));
                content.append(address);
            }

            const actions = element("div", null, "hotel-card-actions");
            actions.append(button, bookingButton);
            const footer = element("div", null, "hotel-card-footer");
            footer.append(createCardPrice(preview), actions);
            content.append(footer);

            card.appendChild(content);
            ui.hotels.appendChild(card);
        }
        if (allHotels.length && filtered.length === 0) {
            ui.hotels.appendChild(element("p", "Aucun hôtel ne correspond à ces filtres.", "status"));
        }
    }

    function coordinate(value, limit) {
        if (value == null || value === "" || !["string", "number"].includes(typeof value) ||
            (typeof value === "string" && !value.trim())) return null;
        const n = Number(value);
        return Number.isFinite(n) && Math.abs(n) <= limit ? n : null;
    }

    function selectedHotel() {
        return allHotels.find(hotel => String(hotel.id) === ui.hotel.value);
    }

    function showSelectedHotel() {
        const hotel = selectedHotel();
        if (!hotel) return;
        const basic = { ...hotel, city: hotel.city || hotel.cityName, photos: array(hotel.photos) };
        const cached = hotelDetailsCache.get(String(hotel.id));
        const details = cached && sameHotel(basic, cached) ? mergeCatalogueDetails(cached, basic) : basic;
        ui.hotelDetails.replaceChildren(displayHotelDetails(details));
    }

    function selectHotel(hotel, scrollToDetails = false) {
        if (!hotel) {
            clearOffers();
            setDetailMode(false);
            return;
        }
        ui.hotel.value = String(hotel.id);
        clearOffers();
        setDetailMode(true);
        showSelectedHotel();

        // Recherche unique pour l'hôtel choisi, avec les critères affichés.
        if (!ui.form.checkValidity() || ui.checkOut.value <= ui.checkIn.value) {
            setStatus(ui.offerStatus, "Complétez les dates et voyageurs, puis recherchez les offres.");
            if (scrollToDetails) ui.form.scrollIntoView({ behavior: "smooth", block: "start" });
            return;
        }
        ui.form.requestSubmit();
        if (scrollToDetails) backToCatalogue.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    function displayHotelDetails(hotel) {
        const panel = element("section", null, "hotel-details-panel");
        const photos = Array.isArray(hotel.photos) ? hotel.photos.filter(validImage) : [];
        if (photos.length) {
            const gallery = element("div", null, "hotel-photo-gallery");
            photos.forEach((url, index) => {
                const button = element("button", null, "gallery-photo");
                button.type = "button";
                button.setAttribute("aria-label", `Agrandir la photo ${index+1} de ${hotel.name}`);
                const img = element("img");
                img.src = url;
                img.alt = `${hotel.name} — photo ${index+1}`;
                img.loading = "lazy";
                img.addEventListener("error", () => {
                    button.remove();
                    if (!gallery.childElementCount) gallery.remove();
                }, { once:true });
                button.appendChild(img);
                button.addEventListener("click", () => {
                    ui.largePhoto.src = url;
                    ui.largePhoto.alt = img.alt;
                    ui.photoDialog.showModal();
                });
                gallery.appendChild(button);
            });
            panel.appendChild(gallery);
        }
        const heading = element("div", null, "detail-heading");
        heading.appendChild(element("h2", hotel.name));
        const rating = Number(hotel.rating);
        if (rating > 0 && rating <= 5) {
            heading.appendChild(element("span", `${rating}/5 · ${hotel.reviewCount || 0} avis Tripadvisor`, "hotel-review-score"));
        }
        panel.append(heading, element("p", stars(hotel.starRating), "hotel-stars"));
        if (hotel.city) panel.appendChild(element("p", hotel.city, "hotel-location"));
        if (hotel.address) panel.appendChild(element("p", "Adresse : " + hotel.address, "hotel-detail-address"));

        const latitude = coordinate(hotel.latitude, 90);
        const longitude = coordinate(hotel.longitude, 180);
        const hasCoordinates = latitude !== null && longitude !== null;
        if (hasCoordinates) {
            panel.appendChild(element("p", "GPS : " + latitude.toFixed(5) + ", " + longitude.toFixed(5), "hotel-detail-address"));
        }
        if (hotel.phone) panel.appendChild(element("p", "Téléphone : " + hotel.phone, "hotel-detail-address"));
        if (hotel.email) panel.appendChild(element("p", "E-mail : " + hotel.email, "hotel-detail-address"));

        // Lien de localisation uniquement à partir des informations retournées.
        if (hasCoordinates || hotel.address) {
            const link = element("a", "Voir la localisation sur Google Maps", "button button-primary");
            const locationQuery = hasCoordinates ? latitude + "," + longitude :
                [hotel.name, hotel.address, hotel.city].filter(Boolean).join(", ");
            link.href = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(locationQuery);
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            link.style.marginTop = "12px";
            panel.appendChild(link);
        }
        if (hotel.description) panel.appendChild(descriptionElement(hotel));
        if (Array.isArray(hotel.tags) && hotel.tags.length) {
            const tags = element("div", null, "hotel-tags");
            for (const tag of hotel.tags) if (tag) tags.appendChild(element("span", tag));
            panel.appendChild(tags);
        }
        const snapshot = createCatalogueOffer(hotel);
        if (snapshot) panel.appendChild(snapshot);
        return panel;
    }

    function getDiscount(offer, demo) {
        const value = Number(offer.discountPercent);
        return !demo && Number.isFinite(value) && value > 0 && value <= 100 ? value : null;
    }

    function displayOffers(data, payload) {
        const catalogueHotel = allHotels.find(hotel => String(hotel.id) === String(data.hotel.id));
        if (catalogueHotel && sameHotel(data.hotel, catalogueHotel)) data = { ...data, hotel: mergeCatalogueDetails(data.hotel, catalogueHotel) };

        const offers = data.offers.filter(offer => offer && offer.price != null &&
            Number.isFinite(Number(offer.price)) && Number(offer.price) > 0);
        activeOffers = { ...data, offers, demo: demoMode || data.demo === true };
        activePayload = payload;
        hotelDetailsCache.set(String(data.hotel.id), data.hotel);
        const photos = Array.isArray(data.hotel.photos) ? data.hotel.photos.filter(validImage) : [];
        if (photos.length) {
            hotelPhotos.set(String(data.hotel.id), photos[0]);
            renderCatalogue();
        }

        setDetailMode(true);
        ui.hotelDetails.replaceChildren(displayHotelDetails(data.hotel));
        // Le nouveau sélecteur remplace les anciens filtres et cartes.
        if (ui.offerFilters) ui.offerFilters.hidden = true;
        if (ui.promoBox) ui.promoBox.hidden = true;

        if (!offers.length) {
            ui.offers.replaceChildren();
            setStatus(ui.offerStatus, "Aucune offre disponible pour ces dates et ces voyageurs. Vous pouvez demander un devis à notre agence.");
            fallbackReservation = { data: activeOffers, payload };
            ui.quote.hidden = false;
            return;
        }

        ui.quote.hidden = true;
        renderOfferPicker();
    }

    function offerRoomName(offer) {
        return offer.room || "Chambre à confirmer";
    }

    function offerBoardingName(offer) {
        return offer.boarding || "Pension à confirmer";
    }

    function occupantsLabel(payload) {
        const adults = payload.rooms.reduce((total, room) => total + Number(room.adults || 0), 0);
        const children = payload.rooms.reduce((total, room) => total + Number(room.children || 0), 0);
        return `${adults} adulte${adults === 1 ? "" : "s"}` +
            (children ? ` · ${children} enfant${children === 1 ? "" : "s"}` : "");
    }

    function pickerValue(label, value, className = "") {
        const cell = element("div", null, "offer-picker-field " + className);
        cell.append(element("span", label, "offer-picker-label"), element("strong", value, "offer-picker-value"));
        return cell;
    }

    function offerAvailability(offer, demo) {
        if (demo) return "Démonstration";
        return offer.onRequest ? "Sur demande" : "À confirmer";
    }

    function renderOfferPicker() {
        if (!activeOffers || !activePayload) return;
        const data = activeOffers;
        const payload = activePayload;
        const offers = [...data.offers].sort((a, b) => Number(a.price) - Number(b.price) ||
            Number(Boolean(a.onRequest)) - Number(Boolean(b.onRequest)));
        if (!offers.length) return;

        ui.offers.replaceChildren();
        setStatus(ui.offerStatus, `${offers.length} offre(s) — du ${formatDate(payload.checkIn)} au ${formatDate(payload.checkOut)}` +
            (data.demo ? " — démonstration uniquement" : ""));

        const panel = element("section", null, "offer-picker-panel");
        panel.appendChild(element("h2", "Choisir votre formule"));
        const row = element("div", null, "offer-picker-grid");
        const roomSelect = element("select");
        roomSelect.id = "offerRoomChoice";
        const boardingSelect = element("select");
        boardingSelect.id = "offerBoardingChoice";

        for (const name of new Set(offers.map(offerRoomName))) {
            roomSelect.add(new Option(name, name));
        }
        roomSelect.value = offerRoomName(offers[0]);

        const priceCell = pickerValue(`Tarif · ${nights(payload)} nuit(s)`, "—", "offer-picker-price");
        const priceText = priceCell.querySelector(".offer-picker-value");
        priceText.setAttribute("aria-live", "polite");
        // Le nombre de chambres est modifiable directement dans la formule.
        // Les valeurs autorisées sont celles du formulaire principal.
        const roomCountSelect = createRoomCountInput("offerRoomCountChoice", payload.rooms.length);

        const roomCount = field("Chambres demandées", roomCountSelect);
        roomCount.classList.add("offer-room-count");
        roomCountSelect.addEventListener("change", () => {
            const count = validRoomCount(roomCountSelect);
            if (!count || searching) {
                if (!count) roomCountSelect.reportValidity();
                roomCountSelect.value = String(payload.rooms.length);
                refreshSelection();
                return;
            }
            const value = String(count);
            if (value === ui.roomCount.value) return;
            ui.roomCount.value = value;
            // Génère les chambres, actualise les occupants et invalide l'ancien tarif.
            ui.roomCount.dispatchEvent(new Event("change", { bubbles: true }));

            // Nouvelle recherche réelle : pas de multiplication du prix précédent.
            if (!ui.form.checkValidity()) {
                ui.travellersPicker.open = true;
                ui.form.scrollIntoView({ behavior: "smooth", block: "start" });
                ui.form.reportValidity();
                return;
            }
            ui.form.requestSubmit();
        });

        const action = element("div", null, "offer-picker-action");
        const next = element("button", "Continuer", "button whatsapp-booking-btn");
        next.type = "button";
        roomCountSelect.addEventListener("input", () => {
            next.disabled = validRoomCount(roomCountSelect) !== payload.rooms.length || !chosenOffer;
        });
        action.appendChild(next);

        row.append(
            field("Type de chambre", roomSelect),
            field("Pension", boardingSelect),
            pickerValue("Occupants", occupantsLabel(payload)),
            roomCount,
            priceCell,
            action
        );
        panel.appendChild(row);

        const summary = element("div", null, "offer-picker-summary");
        const status = element("span", "", "offer-choice-status");
        const discountBadge = element("span", "", "promotion-badge");
        discountBadge.hidden = true;
        const note = element("p", "", "offer-notice");
        note.setAttribute("aria-live", "polite");
        summary.append(status, discountBadge, note);
        panel.appendChild(summary);

        let chosenOffer = null;
        function matchingRoomOffers() {
            return offers.filter(offer => offerRoomName(offer) === roomSelect.value);
        }
        function refreshBoarding() {
            const old = boardingSelect.value;
            const matching = matchingRoomOffers();
            const names = [...new Set(matching.map(offerBoardingName))];
            boardingSelect.replaceChildren(...names.map(name => new Option(name, name)));
            boardingSelect.value = names.includes(old) ? old : (names[0] || "");
            refreshSelection();
        }
        function refreshSelection() {
            const compatible = matchingRoomOffers().filter(offer => offerBoardingName(offer) === boardingSelect.value);
            // Si plusieurs tarifs existent, choisir le moins cher réellement retourné.
            chosenOffer = compatible[0] || null;
            next.disabled = !chosenOffer || validRoomCount(roomCountSelect) !== payload.rooms.length;
            renderOfferPrice(priceText, chosenOffer ? chosenOffer.price : null);
            status.textContent = chosenOffer ? offerAvailability(chosenOffer, data.demo) : "Aucune offre";
            const discount = chosenOffer ? getDiscount(chosenOffer, data.demo) : null;
            discountBadge.hidden = discount === null;
            discountBadge.textContent = discount === null ? "" : `-${discount}%`;
            note.textContent = !chosenOffer ? "Choisissez une autre combinaison." :
                (compatible.length > 1 ? "Tarif le plus bas pour cette combinaison. " : "") +
                (data.demo ? "Prix de démonstration — non garanti." : "Tarif indicatif et disponibilité à confirmer.") +
                (payload.rooms.length > 1 ? " Composition des chambres et portée du tarif à confirmer." : "");
        }
        roomSelect.addEventListener("change", refreshBoarding);
        boardingSelect.addEventListener("change", refreshSelection);
        next.addEventListener("click", () => {
            if (chosenOffer && validRoomCount(roomCountSelect) === payload.rooms.length) openReservation(data, chosenOffer, payload);
        });
        refreshBoarding();

        // Le détail complet reste accessible sans nouvelle requête API.
        const toggle = element("button", `Afficher toutes les offres (${offers.length})`, "button offer-expand-button");
        toggle.type = "button";
        toggle.setAttribute("aria-expanded", "false");
        toggle.setAttribute("aria-controls", "allHotelOffers");
        const all = element("div", null, "all-hotel-offers");
        all.id = "allHotelOffers";
        all.hidden = true;

        for (const offer of offers) {
            const item = element("article", null, "offer-list-row");
            const details = element("div", null, "offer-list-details");
            details.append(element("h3", offerRoomName(offer)), element("p", offerBoardingName(offer), "offer-list-boarding"));
            const badges = element("div", null, "offer-list-badges");
            badges.appendChild(element("span", offerAvailability(offer, data.demo), "offer-choice-status"));
            const discount = getDiscount(offer, data.demo);
            if (discount !== null) badges.appendChild(element("span", `-${discount}%`, "promotion-badge"));
            details.appendChild(badges);

            const people = pickerValue("Occupants", occupantsLabel(payload));
            const rooms = pickerValue("Chambres demandées", String(payload.rooms.length));
            const price = pickerValue("Tarif indicatif", "", "offer-list-price");
            renderOfferPrice(price.querySelector(".offer-picker-value"), offer.price);
            const choose = element("button", "Continuer", "button whatsapp-booking-btn");
            choose.type = "button";
            choose.addEventListener("click", () => openReservation(data, offer, payload));
            item.append(details, people, rooms, price, choose);
            all.appendChild(item);
        }
        toggle.addEventListener("click", () => {
            all.hidden = !all.hidden;
            toggle.setAttribute("aria-expanded", String(!all.hidden));
            toggle.textContent = all.hidden ? `Afficher toutes les offres (${offers.length})` : "Masquer les offres";
        });
        const toggleWrap = element("div", null, "offer-expand-wrap");
        toggleWrap.appendChild(toggle);
        panel.append(toggleWrap, all);
        ui.offers.appendChild(panel);
    }

    ui.form.addEventListener("submit", async event => {
        event.preventDefault();
        if (!validRoomCount(ui.roomCount)) {
            ui.travellersPicker.open = true;
            ui.roomCount.reportValidity();
            return;
        }
        generateRooms();
        if (!ui.form.reportValidity() || searching || !ui.destination.value || ui.hotel.disabled) return;
        ui.travellersPicker.open = false;
        setHeroStatus();
        if (ui.checkOut.value <= ui.checkIn.value) {
            setHeroStatus("La date de départ doit être après l'arrivée.", true);
            return;
        }
        if (!ui.hotel.value) {
            clearOffers();
            setDetailMode(false);
            renderCatalogue();
            setHeroStatus("Choisissez un hôtel dans le catalogue pour vérifier ses tarifs aux dates sélectionnées.");
            ui.hotels.scrollIntoView({ behavior: "smooth", block: "start" });
            return;
        }
        const hotel = allHotels.find(h => String(h.id) === ui.hotel.value);
        if (!hotel) return;
        const payload = {
            cityId: ui.destination.value, hotels: [Number(ui.hotel.value)],
            checkIn: ui.checkIn.value, checkOut: ui.checkOut.value,
            currency: "TND", lang: "fr", onlyAvailable: false, rooms: getRooms()
        };
        clearOffers();
        setDetailMode(true);
        showSelectedHotel();
        backToCatalogue.scrollIntoView({ behavior: "smooth", block: "start" });
        const seq = ++offerSeq;
        offerController = new AbortController();
        searching = true;
        updateSearchButton();
        setStatus(ui.offerStatus, "Recherche des offres…");
        try {
            const data = await getJSON("/hotels/search", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
                signal: offerController.signal
            });
            if (seq !== offerSeq) return;
            if (!data.hotel || String(data.hotel.id) !== String(hotel.id) || !Array.isArray(data.offers)) {
                throw new Error("Les détails de cet hôtel n'ont pas été retournés pour cette recherche.");
            }
            displayOffers(data, payload);
        } catch (error) {
            if (seq !== offerSeq) return;
            setStatus(ui.offerStatus, error.message + " Vous pouvez demander un devis à notre agence.", true);
            fallbackReservation = { data: { hotel: { id: hotel.id, name: hotel.name, city: hotel.cityName }, demo: demoMode }, payload };
            ui.quote.hidden = false;
        } finally {
            if (seq === offerSeq) { searching = false; updateSearchButton(); }
        }
    });

    // Noms des voyageurs : affichage local, séparé des données de recherche API.
    function renderReservationGuests(state, rooms) {
        const signature = rooms.map(room =>
            `${Number(room.adults || 0)}:${Number(room.children || 0)}`
        ).join("|");

        // Ne pas recréer les champs lors d'un changement de date ou de tarif.
        if (state.guestSignature === signature && state.guestInputs) return;

        // Conserver les noms saisis dans cette demande, même si le nombre varie.
        const saved = state.guestNames || new Map();
        for (const guest of state.guestInputs || []) {
            saved.set(guest.key, guest.input.value);
        }
        state.guestNames = saved;

        // Réutiliser le champ d'origine (clientName) pour le premier adulte.
        let container = ui.client.closest(".nlt-reservation-guests");
        if (!container) {
            const original = ui.client.closest(".hotel-field");
            if (!original) return;
            container = element("section", null, "nlt-reservation-guests");
            container.id = "reservationGuests";
            original.replaceWith(container);
        }

        const title = element("h3", "Informations des voyageurs", "nlt-guest-heading");
        title.id = "reservationGuestsTitle";
        container.setAttribute("aria-labelledby", title.id);
        container.replaceChildren(title);

        const entries = [];

        rooms.forEach((room, roomIndex) => {
            const group = element("div", null, "nlt-guest-group");
            const header = element("div", null, "nlt-guest-group-header");
            const label = element("h4", `Chambre ${roomIndex + 1}`);
            const count = Number(room.adults || 0) + Number(room.children || 0);
            header.append(icon("bed"), label,
                element("small", `${count} voyageur${count === 1 ? "" : "s"}`));
            const grid = element("div", null, "nlt-guest-grid");

            for (const [kind, quantity, typeLabel] of [
                ["adult", Number(room.adults || 0), "Adulte"],
                ["child", Number(room.children || 0), "Enfant"]
            ]) {
                for (let i = 0; i < quantity; i++) {
                    const key = `${roomIndex + 1}-${kind}-${i + 1}`;
                    const primary = roomIndex === 0 && kind === "adult" && i === 0;
                    const input = primary ? ui.client : element("input");
                    input.type = "text";
                    input.id = primary ? "clientName" : `reservationGuest-${key}`;
                    input.required = true;
                    input.maxLength = 100;
                    input.pattern = ".*\\S.*";
                    input.title = "Indiquez le nom et le prénom du voyageur.";
                    input.autocomplete = primary ? "name" : "off";
                    input.placeholder = "Nom et prénom";
                    input.value = saved.get(key) || "";

                    const fieldLabel = `${typeLabel} ${i + 1}` +
                        (primary ? " · Référent" : "");
                    const wrapper = field(fieldLabel + " — Nom et prénom", input);
                    wrapper.classList.add("nlt-guest-field");
                    grid.append(wrapper);
                    entries.push({ key, roomIndex, kind, index: i + 1, input });
                }
            }

            group.append(header, grid);
            container.append(group);
        });

        state.guestInputs = entries;
        state.guestSignature = signature;
    }

    // Editeur de séjour propre à la demande de réservation (sans effacer le catalogue).
    function reservationEditor(state, data, initialOffer) {
        let revision = 0;
        let timer = null;
        let controller = null;
        let preferred = initialOffer ? {
            room: offerRoomName(initialOffer),
            boarding: offerBoardingName(initialOffer)
        } : null;

        const send = ui.reservationForm.querySelector('button[type="submit"]');
        const status = element("p", "", "nlt-reservation-update-status");
        status.setAttribute("role", "status");
        status.setAttribute("aria-live", "polite");
        const demoNotice = element("small", "TEST — données de démonstration", "nlt-ticket-demo");
        demoNotice.hidden = !state.demo;

        // Dates modifiables, nuitées calculées.
        const dates = element("div", null, "reservation-meta nlt-reservation-edit-dates");
        const arrival = element("input");
        arrival.type = "date";
        arrival.id = "reservationCheckIn";
        arrival.required = true;
        arrival.min = state.demo ? "" : localDate();
        arrival.value = state.payload.checkIn;
        const departure = element("input");
        departure.type = "date";
        departure.id = "reservationCheckOut";
        departure.required = true;
        departure.value = state.payload.checkOut;
        departure.min = nextDay(arrival.value);
        for (const [label, input] of [["Arrivée", arrival], ["Départ", departure]]) {
            const item = element("div", null, "reservation-meta-item");
            const copy = element("div", null, "nlt-edit-date-copy");
            const caption = element("label", label);
            caption.htmlFor = input.id;
            copy.append(caption, input);
            item.append(icon("calendar"), copy);
            dates.append(item);
        }

        const metrics = element("div", null, "nlt-ticket-metrics");
        const nightValue = element("strong", nights(state.payload), "nlt-edit-nights");
        const nightMetric = element("div", null, "nlt-ticket-metric");
        nightMetric.append(icon("moon"), nightValue, element("small", "Nuitées"));

        const count = createRoomCountInput("reservationRoomCount", state.payload.rooms.length, "nlt-metric-select");
        const countLabel = element("label", "Chambres");
        countLabel.htmlFor = count.id;
        const countMetric = element("div", null, "nlt-ticket-metric");
        countMetric.append(icon("bed"), count, countLabel);
        const adultMetric = element("div", null, "nlt-ticket-metric");
        const adultTotal = element("strong", "—");
        metrics.append(nightMetric, countMetric, adultMetric);

        // Composition réelle de chaque chambre (les âges sont conservés).
        const roomsBox = element("div", null, "nlt-reservation-rooms");
        let controls = [];

        function readRooms() {
            return controls.map((row, index) => ({
                roomNumber: index + 1,
                adults: Number(row.adults.value),
                children: Number(row.children.value),
                childrenAges: row.ages.map(input =>
                    input.value === "" ? null : Number(input.value))
            }));
        }

        function renderAges(row, index, previous = []) {
            row.ages = [];
            row.ageBox.replaceChildren();
            for (let i = 0; i < Number(row.children.value); i++) {
                const age = element("input");
                age.type = "number";
                age.id = `reservationChildAge-${index + 1}-${i + 1}`;
                age.min = "0";
                age.max = "17";
                age.step = "1";
                age.required = true;
                age.placeholder = "Âge";
                if (previous[i] != null) age.value = String(previous[i]);
                age.addEventListener("input", schedule);
                row.ages.push(age);
                row.ageBox.append(field(`Âge enfant ${i + 1}`, age));
            }
            row.ageBox.hidden = !row.ages.length;
        }

        function renderRooms(previous) {
            controls = [];
            roomsBox.replaceChildren();
            adultMetric.replaceChildren(icon("users"));
            const multiple = Number(count.value) > 1;
            for (let i = 0; i < Number(count.value); i++) {
                const saved = previous[i] || { adults: 2, children: 0, childrenAges: [] };
                const block = element("div", null, "nlt-reservation-room");
                if (multiple) block.append(element("h3", `Chambre ${i + 1}`));
                const rowFields = element("div", null, "nlt-reservation-room-fields");
                const adults = selectNumber(`reservationAdults-${i + 1}`, 1, 4, saved.adults);
                adults.required = true;
                const children = selectNumber(`reservationChildren-${i + 1}`, 0, 3, saved.children || 0);
                children.required = true;
                const ageBox = element("div", null, "nlt-reservation-child-ages");
                const row = { adults, children, ageBox, ages: [] };
                controls.push(row);
                if (multiple) rowFields.append(field("Adultes", adults));
                else {
                    adults.classList.add("nlt-metric-select");
                    const label = element("label", "Adultes");
                    label.htmlFor = adults.id;
                    adultMetric.append(adults, label);
                }
                rowFields.append(field("Enfants", children));
                block.append(rowFields, ageBox);
                roomsBox.append(block);
                renderAges(row, i, saved.childrenAges || []);
                adults.addEventListener("change", schedule);
                children.addEventListener("change", () => {
                    const ages = row.ages.map(age => age.value === "" ? null : Number(age.value));
                    renderAges(row, i, ages);
                    schedule();
                });
            }
            if (multiple) adultMetric.append(adultTotal, element("small", "Adultes au total"));
        }

        // Choix d'une formule effectivement retournée pour les critères du séjour.
        const formula = element("select");
        formula.id = "reservationFormula";
        const formulaField = field("Formule souhaitée", formula);
        formulaField.classList.add("nlt-reservation-formula");
        const price = element("div", null, "nlt-ticket-price");
        const priceCopy = element("div");
        const priceLabel = element("small", "Tarif indicatif");
        const priceValue = element("strong", "Devis à confirmer");
        priceValue.setAttribute("aria-live", "polite");
        priceCopy.append(priceLabel, priceValue);
        price.append(priceCopy, icon("tag"));
        let availableOffers = [];

        function updatePrice() {
            priceLabel.textContent = state.offer ? "Tarif indicatif" : "Tarif";
            priceValue.textContent = state.pending ? "Recherche du tarif…" :
                state.offer ? displayOfferPrice(state.offer.price) : "Devis à confirmer";
            demoNotice.hidden = !state.demo;
        }

        function setOffers(offers, exactOffer = null) {
            availableOffers = array(offers).filter(offer => offer && offer.price != null &&
                Number.isFinite(Number(offer.price)) && Number(offer.price) > 0);
            if (exactOffer && !availableOffers.includes(exactOffer)) availableOffers.unshift(exactOffer);
            availableOffers.sort((a, b) => Number(a.price) - Number(b.price));
            formula.replaceChildren(new Option("Demande de devis", ""));
            availableOffers.forEach((offer, index) => {
                formula.add(new Option(
                    `${offerRoomName(offer)} · ${offerBoardingName(offer)} — ${displayOfferPrice(offer.price)}`,
                    String(index)
                ));
            });
            let index = exactOffer ? availableOffers.indexOf(exactOffer) : -1;
            if (index < 0 && preferred) index = availableOffers.findIndex(offer =>
                preferred.room === offerRoomName(offer) && preferred.boarding === offerBoardingName(offer));
            formula.value = index < 0 ? "" : String(index);
            state.offer = index < 0 ? null : availableOffers[index];
            formula.disabled = false;
            updatePrice();
        }

        formula.addEventListener("change", () => {
            if (state.pending || !state.valid) return;
            state.offer = formula.value === "" ? null : availableOffers[Number(formula.value)] || null;
            preferred = state.offer ? { room: offerRoomName(state.offer), boarding: offerBoardingName(state.offer) } : null;
            status.textContent = state.offer ? "Tarif indicatif — disponibilité à confirmer." : "Vous pouvez envoyer une demande de devis.";
            updatePrice();
        });

        function setSendEnabled(enabled) {
            if (send) send.disabled = !enabled;
        }

        function invalidateRequest() {
            ++revision;
            clearTimeout(timer);
            controller?.abort();
            controller = null;
        }

        state.cancel = invalidateRequest;

        function snapshot() {
            return {
                ...state.payload,
                checkIn: arrival.value,
                checkOut: departure.value,
                rooms: readRooms()
            };
        }

        function updateMetrics(draft) {
            const n = draft.checkIn && draft.checkOut ? nights(draft) : NaN;
            nightValue.textContent = Number.isFinite(n) && n > 0 ? String(n) : "—";
            adultTotal.textContent = String(draft.rooms.reduce((sum, room) => sum + room.adults, 0));
        }

        function validate(draft) {
            const inputs = [arrival, departure, count, ...controls.flatMap(row =>
                [row.adults, row.children, ...row.ages])];
            return inputs.every(input => input.checkValidity()) &&
                draft.checkIn && draft.checkOut && nights(draft) > 0 &&
                validRoomCount(count) > 0 && draft.rooms.length === validRoomCount(count) &&
                draft.rooms.every(room => room.adults >= 1 && room.adults <= 4 &&
                    room.children >= 0 && room.children <= 3 &&
                    room.childrenAges.length === room.children &&
                    room.childrenAges.every(age => Number.isInteger(age) && age >= 0 && age <= 17));
        }

        async function refresh(draft, seq) {
            if (currentReservation !== state || seq !== revision) return;
            controller = new AbortController();
            try {
                const response = await getJSON("/hotels/search", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(draft),
                    signal: controller.signal
                });
                if (currentReservation !== state || seq !== revision) return;
                if (!response.hotel || String(response.hotel.id) !== String(state.hotel.id) ||
                    !Array.isArray(response.offers)) throw new Error("Réponse de recherche invalide.");
                state.demo = demoMode || response.demo === true;
                state.pending = false;
                setOffers(response.offers);
                status.textContent = state.offer
                    ? "Tarif actualisé — disponibilité à confirmer."
                    : availableOffers.length
                        ? "Sélectionnez une formule disponible ou envoyez une demande de devis."
                        : "Aucune offre pour ces critères. Vous pouvez demander un devis.";
            } catch (error) {
                if (currentReservation !== state || seq !== revision) return;
                state.pending = false;
                setOffers([]);
                status.textContent = "Tarif non vérifié. Vous pouvez envoyer une demande de devis.";
            } finally {
                if (currentReservation === state && seq === revision) {
                    controller = null;
                    setSendEnabled(state.valid && !state.pending);
                }
            }
        }

        function schedule() {
            invalidateRequest();
            const draft = snapshot();
            renderReservationGuests(state, draft.rooms);
            updateMetrics(draft);
            state.offer = null; // Ne jamais conserver un prix pour d'anciens critères.
            availableOffers = [];
            formula.replaceChildren(new Option("Demande de devis", ""));
            formula.disabled = true;
            state.valid = Boolean(validate(draft));
            state.pending = state.valid;
            updatePrice();
            setSendEnabled(false);

            if (!state.valid) {
                status.textContent = "Vérifiez les dates, les voyageurs et les âges des enfants.";
                return;
            }
            state.payload = draft;
            status.textContent = "Actualisation des offres en cours…";
            const seq = revision;
            timer = setTimeout(() => refresh(draft, seq), 300);
        }

        arrival.addEventListener("input", () => {
            if (arrival.value) {
                departure.min = nextDay(arrival.value);
                if (!departure.value || departure.value <= arrival.value) departure.value = departure.min;
            }
            schedule();
        });
        departure.addEventListener("input", schedule);
        let roomCountDirty = false;
        count.addEventListener("input", () => {
            roomCountDirty = true;
            // Ne jamais envoyer une réservation avec la composition ou le prix précédent.
            invalidateRequest();
            state.valid = false;
            state.pending = false;
            state.offer = null;
            formula.disabled = true;
            updatePrice();
            setSendEnabled(false);
        });
        function commitReservationRoomCount() {
            roomCountDirty = false;
            const requested = validRoomCount(count);
            if (!requested) {
                count.reportValidity();
                schedule();
                return;
            }
            const previous = readRooms();
            if (previous.length !== requested) renderRooms(previous);
            schedule();
        }
        count.addEventListener("change", commitReservationRoomCount);
        count.addEventListener("blur", () => {
            if (roomCountDirty) commitReservationRoomCount();
        });

        renderRooms(state.payload.rooms);
        renderReservationGuests(state, readRooms());
        updateMetrics(snapshot());
        state.valid = Boolean(validate(snapshot()));
        state.pending = false;
        setOffers(data.offers, initialOffer);
        setSendEnabled(state.valid);
        status.textContent = state.offer ? "Tarif indicatif — disponibilité à confirmer." :
            "Vous pouvez modifier les critères avant d’envoyer votre demande.";

        return [dates, metrics, roomsBox, formulaField, price, status, demoNotice];
    }

    function openReservation(data, offer, payload) {
        currentReservation?.cancel?.();
        ui.reservationForm.reset();
        const stored = allHotels.find(hotel => sameHotel(data.hotel, hotel));
        const hotel = stored ? mergeCatalogueDetails(data.hotel, hotelPreview(stored)) : data.hotel;
        currentReservation = { hotel, offer, payload, demo: demoMode || data.demo === true };

        const display = hotelDisplayName(hotel.name);
        const property = element("div", null, "nlt-ticket-property");
        const thumb = element("div", null, "nlt-ticket-photo");
        const choices = imageChoices(hotel);
        if (choices.length) {
            const img = element("img");
            img.alt = hotel.name;
            let current = 0;
            img.addEventListener("error", () => {
                if (++current < choices.length) img.src = choices[current];
                else thumb.replaceChildren(icon("hotel"));
            });
            img.src = choices[0];
            thumb.append(img);
        } else thumb.append(icon("hotel"));
        const identity = element("div", null, "nlt-ticket-identity");
        const category = Number(hotel.starRating);
        if (Number.isInteger(category) && category >= 1 && category <= 5) {
            const rating = element("span", stars(category), "nlt-ticket-stars");
            rating.setAttribute("aria-label", category + " étoile(s)");
            identity.append(rating);
        }
        identity.append(element("strong", display.name, "reservation-hotel-name"));
        const place = [hotel.cityName || hotel.city, hotel.country].filter(Boolean).join(", ");
        if (place) {
            const location = element("p", null, "nlt-ticket-location");
            location.append(icon("pin"), element("span", place));
            identity.append(location);
        }
        if (display.policy) identity.append(element("small", display.policy));
        property.append(thumb, identity);

        const editor = reservationEditor(currentReservation, data, offer);
        ui.summary.replaceChildren(property, ...editor);
        ui.dialog.showModal();
    }

    ui.reservationForm.addEventListener("submit", event => {
        event.preventDefault();
        if (!currentReservation || currentReservation.pending || !currentReservation.valid ||
            !ui.reservationForm.reportValidity()) return;
        const { hotel, offer, payload, demo } = currentReservation;
        const name = ui.client.value.trim();
        if (!name) { ui.client.focus(); return; }
        // Tous les noms sont requis. Ils ne sont utilisés que pour la demande WhatsApp.
        const guests = currentReservation.guestInputs || [];
        const expected = payload.rooms.reduce((sum, room) =>
            sum + Number(room.adults || 0) + Number(room.children || 0), 0);
        if (guests.length !== expected) {
            renderReservationGuests(currentReservation, payload.rooms);
            return;
        }
        const invalidGuest = guests.find(guest => !guest.input.value.trim());
        if (invalidGuest) {
            invalidGuest.input.focus();
            invalidGuest.input.reportValidity();
            return;
        }

        const roomLines = payload.rooms.flatMap((room, index) => {
            const adults = Number(room.adults || 0);
            const children = Number(room.children || 0);
            const ages = array(room.childrenAges).filter(age => age != null && age !== "");
            const summary = `• Chambre ${room.roomNumber ?? index + 1} : ${adults} adulte${adults === 1 ? "" : "s"}, ${children} enfant${children === 1 ? "" : "s"}` +
                (ages.length ? ` (âges : ${ages.join(", ")} ans)` : "");

            const names = guests.filter(guest => guest.roomIndex === index)
                .map(guest => {
                    const kind = guest.kind === "adult" ? "Adulte" : "Enfant";
                    return `  - ${kind} ${guest.index} : ${guest.input.value.trim()}`;
                });
            return [summary, ...names];
        });
        const message = [
            demo ? "⚠️ *TEST — DONNÉES DE DÉMONSTRATION*" : null,
            "📩 *NOUVELLE DEMANDE DE RÉSERVATION*",
            "_No Limits Travels by Eya_",
            "",
            "━━━━━━━━━━━━━━━━━━",
            "",
            "👤 *CLIENT*",
            name,
            "",
            "🏨 *HÔTEL ET SÉJOUR*",
            `• Hôtel : ${hotel.name}`,
            `• Destination : ${hotel.city || hotel.cityName || "À confirmer"}`,
            `• Arrivée : ${formatDate(payload.checkIn)}`,
            `• Départ : ${formatDate(payload.checkOut)}`,
            `• Durée : ${nights(payload)} nuit${nights(payload) === 1 ? "" : "s"}`,
            "",
            "🛏️ *CHAMBRES ET VOYAGEURS*",
            `• Nombre de chambres : ${payload.rooms.length}`,
            `• Voyageurs : ${occupantsLabel(payload)}`,
            ...roomLines,
            offer && offer.room ? `• Type : ${offer.room}` : null,
            offer && offer.boarding ? `• Pension : ${offer.boarding}` : null,
            "",
            "💳 *TARIF*",
            offer ? `${displayOfferPrice(offer.price)} — tarif indicatif à confirmer` : "Devis à établir",
            payload.rooms.length > 1 && offer ? "Composition des chambres et portée du tarif à confirmer." : null,
            "",
            "📝 *DEMANDES PARTICULIÈRES*",
            ui.notes.value.trim() || "Aucune",
            "",
            "━━━━━━━━━━━━━━━━━━",
            "",
            "Merci de me confirmer le tarif et la disponibilité."
        ].filter(line => line !== null).join("\n");
        const url = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
        window.open(url, "_blank", "noopener,noreferrer");
        ui.dialog.close();
    });

    $("closeReservation")?.addEventListener("click", () => ui.dialog.close());
    $("closePhoto")?.addEventListener("click", () => ui.photoDialog.close());
    ui.dialog.addEventListener("close", () => {
        if (ui.dialog.open) return;
        currentReservation?.cancel?.();
        currentReservation = null;
        const send = ui.reservationForm.querySelector('button[type="submit"]');
        if (send) send.disabled = false;
    });
    ui.quote.addEventListener("click", () => {
        if (fallbackReservation) openReservation(fallbackReservation.data, null, fallbackReservation.payload);
    });

    ui.destination.addEventListener("change", () => {
        ui.name.value = "";
        ui.stars.value = "0";
        loadHotels(ui.destination.value);
    });
    commitRoomCountOnEnter(ui.roomCount);
    ui.roomCount.addEventListener("change", generateRooms);
    ui.rooms.addEventListener("change", updateTravellersSummary);
    ui.applyTravellers.addEventListener("click", () => {
        if (!validRoomCount(ui.roomCount)) {
            ui.roomCount.reportValidity();
            return;
        }
        generateRooms();
        const invalid = [...ui.travellersPicker.querySelectorAll("input, select")].find(input => !input.checkValidity());
        if (invalid) { invalid.reportValidity(); return; }
        updateTravellersSummary();
        ui.travellersPicker.open = false;
        ui.travellersPicker.querySelector("summary")?.focus();
    });
    ui.form.addEventListener("invalid", event => {
        if (ui.travellersPicker.contains(event.target)) ui.travellersPicker.open = true;
    }, true);
    document.addEventListener("click", event => {
        if (ui.travellersPicker.open && !ui.travellersPicker.contains(event.target)) {
            ui.travellersPicker.open = false;
        }
    });
    ui.tag.addEventListener("change", () => {
        refreshHotelOptions();
        clearOffers();
        setDetailMode(false);
        setHeroStatus();
        renderCatalogue();
    });
    ui.checkIn.addEventListener("change", () => {
        if (!ui.checkIn.value) return;
        try {
            ui.checkOut.min = nextDay(ui.checkIn.value);
            if (!ui.checkOut.value || ui.checkOut.value <= ui.checkIn.value) ui.checkOut.value = ui.checkOut.min;
        } catch { ui.checkOut.min = ""; }
    });
    function stayCriteriaChanged(event) {
        if ([ui.hotel, ui.destination, ui.tag].includes(event.target)) return;
        setHeroStatus();
        clearOffers();
        if (detailMode) {
            showSelectedHotel();
            if (selectedHotel()) setStatus(ui.offerStatus, "Critères modifiés. Recherchez les offres pour votre nouveau séjour.");
        }
    }
    ui.form.addEventListener("input", stayCriteriaChanged);
    ui.form.addEventListener("change", event => {
        if (event.target === ui.hotel) {
            clearOffers();
            setDetailMode(false);
            setHeroStatus();
        } else {
            stayCriteriaChanged(event);
        }
    });
    ui.name.addEventListener("input", renderCatalogue);
    ui.stars.addEventListener("change", renderCatalogue);
    ui.hotelSort.addEventListener("change", renderCatalogue);
    $("backToTop")?.addEventListener("click", event => {
        event.preventDefault(); window.scrollTo({ top:0, behavior:"smooth" });
    });

    ui.hotelDetails.style.scrollMarginTop = "130px";
    generateRooms();
    setDates(false);
    loadCities();
})();
