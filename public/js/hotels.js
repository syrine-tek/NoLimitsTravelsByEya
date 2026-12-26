
const whatsappNumber = "21624063569";

let hotels = [];
let selectedHotel = null;

const hotelList = document.getElementById("hotel-list");
const searchForm = document.getElementById("hotel-search");
const bookingForm = document.getElementById("booking-form");

const cityFilter = document.getElementById("city-filter");
const nameFilter = document.getElementById("name-filter");

const checkIn = document.getElementById("check-in");
const checkOut = document.getElementById("check-out");

const roomCount = document.getElementById("room-count");
const roomDetails = document.getElementById("room-details");


// ==========================
// GESTION DES DATES
// ==========================

function localDate(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}

function formatDate(value) {
    return value.split("-").reverse().join("/");
}

function getNights() {
    if (!checkIn.value || !checkOut.value) {
        return 0;
    }

    return Math.round(
        (Date.parse(checkOut.value) -
         Date.parse(checkIn.value)) / 86400000
    );
}

checkIn.min = localDate(new Date());

function updateDates() {

    if (!checkIn.value) {
        document.getElementById("night-count").textContent = "";
        return;
    }

    const nextDay = new Date(checkIn.value + "T12:00:00");

    nextDay.setDate(nextDay.getDate() + 1);

    checkOut.min = localDate(nextDay);

    if (checkOut.value < checkOut.min) {
        checkOut.value = "";
    }

    const nights = getNights();

    document.getElementById("night-count").textContent =
        nights > 0
            ? `Durée du séjour : ${nights} nuit(s)`
            : "";
}

checkIn.addEventListener("change", updateDates);
checkOut.addEventListener("change", updateDates);


// ==========================
// CHARGEMENT DEPUIS SUPABASE
// ==========================

async function loadHotels() {

    hotelList.textContent = "Chargement des hôtels...";

    try {

        const { data, error } = await db
            .from("hotels")
            .select("*")
            .eq("published", true)
            .order("name");

        if (error) {
            throw error;
        }

        hotels = data || [];

        updateDestinations();
        displayHotels(hotels);

        console.log("Hôtels chargés :", hotels);

    } catch (error) {

        console.error("Erreur Supabase :", error);

        hotelList.textContent =
            "Impossible de charger les hôtels.";

    }
}


// ==========================
// DESTINATIONS AUTOMATIQUES
// ==========================

function updateDestinations() {

    cityFilter.replaceChildren(
        new Option("Toutes les destinations", "")
    );

    const cities = [...new Set(
        hotels.map(hotel => hotel.city)
    )].sort();

    cities.forEach(city => {
        cityFilter.add(new Option(city, city));
    });
}


// ==========================
// AFFICHAGE DES HOTELS
// ==========================

function displayHotels(list) {

    hotelList.replaceChildren();

    if (list.length === 0) {

        hotelList.textContent = "Aucun hôtel trouvé.";
        return;

    }

    const today = localDate(new Date());

    list.forEach(hotel => {

        const card = document.createElement("article");

        card.className = "hotel-card";

        card.innerHTML = `
            <img loading="lazy" alt="">

            <div class="hotel-card-info">

                <div class="hotel-stars"></div>

                <h3></h3>

                <p class="hotel-city"></p>

                <p class="hotel-description"></p>

                <p class="hotel-promo" hidden></p>

                <p class="hotel-price"></p>

                <button type="button"
                        class="hotel-btn choose-hotel">
                    Choisir cet hôtel
                </button>

            </div>
        `;

        const image = card.querySelector("img");

        image.src = hotel.image || "images/logo.webp";
        image.alt = hotel.name;

        image.addEventListener("error", function () {
            if (!this.src.endsWith("/images/logo.webp")) {
                this.src = "images/logo.webp";
            }
        });

        card.querySelector("h3").textContent =
            hotel.name;

        card.querySelector(".hotel-stars").textContent =
            "★".repeat(hotel.stars);

        card.querySelector(".hotel-city").textContent =
            hotel.city + ", Tunisie";

        card.querySelector(".hotel-description").textContent =
            hotel.description || "";

        const promotion = card.querySelector(".hotel-promo");

        if (
            hotel.promotion &&
            hotel.promo_end &&
            hotel.promo_end >= today
        ) {

            promotion.textContent = hotel.promotion;
            promotion.hidden = false;

        }

        const price = card.querySelector(".hotel-price");

        if (
            hotel.price_from !== null &&
            hotel.price_valid_until &&
            hotel.price_valid_until >= today
        ) {

            price.textContent =
                "À partir de " +
                hotel.price_from +
                " DT / nuit — tarif indicatif";

        } else {

            price.textContent =
                "Tarif et disponibilité sur demande";

        }

        card.querySelector(".choose-hotel").dataset.id =
            hotel.id;

        hotelList.appendChild(card);

    });
}


// ==========================
// RECHERCHE
// ==========================

searchForm.addEventListener("submit", function (event) {

    event.preventDefault();

    const city = cityFilter.value;

    const name = nameFilter.value.trim().toLowerCase();

    const results = hotels.filter(hotel => {

        return (
            (city === "" || hotel.city === city) &&
            hotel.name.toLowerCase().includes(name)
        );

    });

    displayHotels(results);

});


// ==========================
// SELECTION D'UN HOTEL
// ==========================

hotelList.addEventListener("click", function (event) {

    const button = event.target.closest(".choose-hotel");

    if (!button) return;

    selectedHotel = hotels.find(hotel =>
        String(hotel.id) === button.dataset.id
    );

    if (!selectedHotel) return;

    document.getElementById("selected-hotel").value =
        selectedHotel.name;

    bookingForm.hidden = false;

    bookingForm.scrollIntoView({
        behavior: "smooth",
        block: "start"
    });

});


// ==========================
// CONFIGURATION DES CHAMBRES
// ==========================

function createRoom(number) {

    const room = document.createElement("fieldset");

    room.className = "room-box";

    room.innerHTML = `

        <legend>Chambre ${number}</legend>

        <div class="room-grid">

            <label>
                Type de chambre

                <select class="room-type">
                    <option>Selon disponibilité</option>
                    <option>Single</option>
                    <option>Double</option>
                    <option>Triple</option>
                    <option>Quadruple</option>
                    <option>Familiale</option>
                    <option>Suite</option>
                </select>
            </label>

            <label>
                Adultes

                <input type="number"
                       class="adults"
                       min="1"
                       max="6"
                       value="2"
                       required>
            </label>

            <label>
                Enfants

                <select class="children">
                    <option value="0">0</option>
                    <option value="1">1</option>
                    <option value="2">2</option>
                    <option value="3">3</option>
                    <option value="4">4</option>
                </select>
            </label>

        </div>

        <div class="child-ages"></div>

    `;

    const children = room.querySelector(".children");
    const ages = room.querySelector(".child-ages");

    children.addEventListener("change", function () {

        while (ages.children.length > Number(children.value)) {
            ages.lastElementChild.remove();
        }

        while (ages.children.length < Number(children.value)) {

            const index = ages.children.length + 1;

            const label = document.createElement("label");

            label.innerHTML = `
                Âge de l'enfant ${index}

                <input type="number"
                       class="child-age"
                       min="0"
                       max="17"
                       required>
            `;

            ages.appendChild(label);

        }

    });

    return room;
}


function updateRooms() {

    const total = Number(roomCount.value);

    while (roomDetails.children.length > total) {

        roomDetails.lastElementChild.remove();

    }

    while (roomDetails.children.length < total) {

        const number = roomDetails.children.length + 1;

        roomDetails.appendChild(createRoom(number));

    }
}

roomCount.addEventListener("change", updateRooms);

updateRooms();


// ==========================
// DEMANDE WHATSAPP
// ==========================

bookingForm.addEventListener("submit", function (event) {

    event.preventDefault();

    if (!selectedHotel) return;

    const nights = getNights();

    if (nights <= 0 || checkIn.value < checkIn.min) {

        alert("Veuillez vérifier vos dates de séjour.");

        return;

    }

    const name =
        document.getElementById("customer-name").value.trim();

    const board =
        document.getElementById("board").value;

    const budget =
        document.getElementById("budget").value;

    const notes =
        document.getElementById("notes").value.trim();

    if (!name) {

        alert("Veuillez saisir votre nom.");

        return;

    }

    let message =
        "*NOUVELLE DEMANDE DE RESERVATION*\n\n" +

        "*Hôtel :* " + selectedHotel.name + "\n" +

        "*Destination :* " + selectedHotel.city + "\n" +

        "*Arrivée :* " + formatDate(checkIn.value) + "\n" +

        "*Départ :* " + formatDate(checkOut.value) + "\n" +

        "*Durée :* " + nights + " nuit(s)\n" +

        "*Nombre de chambres :* " + roomCount.value + "\n\n";


    document.querySelectorAll(".room-box")
        .forEach(function (room, index) {

            const type =
                room.querySelector(".room-type").value;

            const adults =
                room.querySelector(".adults").value;

            const children =
                room.querySelector(".children").value;

            const ages = Array.from(
                room.querySelectorAll(".child-age")
            ).map(input => input.value + " ans");

            message +=
                "*Chambre " + (index + 1) + "*\n" +

                "Type : " + type + "\n" +

                "Adultes : " + adults + "\n" +

                "Enfants : " + children + "\n";

            if (ages.length > 0) {

                message +=
                    "Âges : " + ages.join(", ") + "\n";

            }

            message += "\n";

        });


    message +=
        "*Pension :* " + board + "\n" +

        "*Client :* " + name + "\n";

    if (budget) {

        message += "*Budget :* " + budget + " TND\n";

    }

    if (notes) {

        message += "*Remarques :* " + notes + "\n";

    }

    message +=
        "\nMerci de me confirmer le tarif et la disponibilité.";

    const url =
        "https://wa.me/" +
        whatsappNumber +
        "?text=" +
        encodeURIComponent(message);

    window.location.href = url;

});


// ==========================
// INITIALISATION
// ==========================

loadHotels();
