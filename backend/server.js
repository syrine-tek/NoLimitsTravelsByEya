const express = require("express");
const cors = require("cors");
const fs = require("fs/promises");
const { existsSync } = require("fs");
const path = require("path");

const app = express();

const PORT = Number(process.env.PORT || 3001);
const HOST = process.env.HOST || "127.0.0.1";

const LIVE_MODE = process.env.NLT_MODE === "live";
const VERSION = "3.1";

const PROJECT_DIR = path.resolve(__dirname, "..");
const PUBLIC_DIR = path.join(PROJECT_DIR, "public");

const LOCAL_PREVIEW =
    ["127.0.0.1", "localhost", "::1"].includes(HOST) &&
    process.env.NODE_ENV !== "production";


// =====================================
// CONFIGURATION
// =====================================

app.disable("x-powered-by");

app.use(cors({
    origin: [
        "http://127.0.0.1:5500",
        "http://localhost:5500",
        "http://127.0.0.1:3001",
        "http://localhost:3001"
    ]
}));

app.use(express.json({
    limit: "64kb"
}));


// =====================================
// AFFICHAGE DES REQUETES
// =====================================

app.use((req, res, next) => {

    console.log(
        `[${LIVE_MODE ? "LIVE" : "TEST"}] ` +
        `${req.method} ${req.path}`
    );

    next();

});


// =====================================
// API SUPABASE
// =====================================

app.use(
    "/api/catalogue",
    require("./catalogue.js")
);


// =====================================
// VERIFICATION DU BACKEND
// =====================================

app.get("/api/status", (req, res) => {

    res.json({

        success: true,

        agency: "No Limits Travels by Eya",

        version: VERSION,

        mode: LIVE_MODE ? "live" : "test",

        port: PORT,

        source: LIVE_MODE
            ? "API No Limits Travels"
            : "Fichiers JSON locaux",

        frontend: {

            publicFolder: existsSync(
                path.join(
                    PUBLIC_DIR,
                    "hotels.html"
                )
            ),

            rootFolder:
                LOCAL_PREVIEW &&
                existsSync(
                    path.join(
                        PROJECT_DIR,
                        "hotels.html"
                    )
                )
        }

    });

});


// =====================================
// LECTURE DES FICHIERS JSON
// =====================================

async function readJSON(filename) {

    const filePath = path.join(
        __dirname,
        "data",
        filename
    );

    const content = await fs.readFile(
        filePath,
        "utf8"
    );

    return JSON.parse(
        content.replace(/^\uFEFF/, "")
    );
}


// =====================================
// MODE LIVE
// =====================================

if (LIVE_MODE) {

    const nltRouter =
        require("./nlt-live.js");

    app.use("/api", nltRouter);

    console.log("MODE LIVE ACTIVE");


// =====================================
// MODE TEST
// =====================================

} else {

    console.log("MODE TEST ACTIVE");


    // ---------------------------------
    // API DESTINATIONS
    // ---------------------------------

    app.get("/api/cities", async (req, res) => {

        try {

            const data =
                await readJSON("cities.json");

            const cities = data.cities.map(city => ({

                id: String(city.id),

                name: city.name,

                hotelCount: city.hotelCount

            }));

            cities.sort((a, b) =>
                a.name.localeCompare(b.name, "fr")
            );

            res.json({

                success: true,

                demo: true,

                total: cities.length,

                cities

            });

        } catch (error) {

            console.error(error.message);

            res.status(500).json({

                success: false,

                message:
                    "Erreur de chargement des destinations"

            });
        }

    });


    // ---------------------------------
    // API HOTELS PAR DESTINATION
    // ---------------------------------

    app.get("/api/hotels/by-city", async (req, res) => {

        try {

            const cityId = String(
                req.query.cityId || ""
            );

            if (!/^\d{1,10}$/.test(cityId)) {

                return res.status(400).json({

                    success: false,

                    message: "Destination invalide"

                });
            }

            const data = await readJSON(
                `hotels-${cityId}.json`
            );

            const hotels = data.hotels.map(hotel => ({

                id: String(hotel.externalHotelId),

                name: hotel.name,

                starRating: hotel.starRating,

                cityName: hotel.cityName

            }));

            hotels.sort((a, b) =>
                a.name.localeCompare(b.name, "fr")
            );

            res.json({

                success: true,

                demo: true,

                total: hotels.length,

                hotels

            });

        } catch (error) {

            if (error.code === "ENOENT") {

                return res.status(404).json({

                    success: false,

                    message:
                        "Destination non disponible en mode test"

                });
            }

            console.error(error.message);

            res.status(500).json({

                success: false,

                message:
                    "Erreur de chargement des hôtels"

            });
        }

    });


    // ---------------------------------
    // API RECHERCHE DES OFFRES
    // ---------------------------------

    app.post("/api/hotels/search", async (req, res) => {

        try {

            const {

                cityId,

                hotels,

                checkIn,

                checkOut,

                rooms

            } = req.body || {};

            if (

                !cityId ||

                !Array.isArray(hotels) ||

                hotels.length === 0 ||

                !checkIn ||

                !checkOut ||

                !Array.isArray(rooms) ||

                rooms.length === 0 ||

                checkOut <= checkIn

            ) {

                return res.status(400).json({

                    success: false,

                    message:
                        "Informations de recherche invalides"

                });
            }


            const matchesDemo =

                String(cityId) === "34" &&

                hotels.length === 1 &&

                String(hotels[0]) === "396" &&

                checkIn === "2026-12-31" &&

                checkOut === "2027-01-01" &&

                rooms.length === 1 &&

                rooms[0]?.adults === 2 &&

                rooms[0]?.children === 0;


            if (!matchesDemo) {

                return res.status(404).json({

                    success: false,

                    message:
                        "Aucune donnée de test pour ces critères"

                });
            }

            const data = await readJSON(
                "search-396.json"
            );

            res.json({

                ...data,

                demo: true

            });

        } catch (error) {

            console.error(error.message);

            res.status(500).json({

                success: false,

                message:
                    "Erreur de recherche des offres"

            });
        }

    });

}


// =====================================
// ROUTE API NON TROUVEE
// =====================================

app.use("/api", (req, res) => {

    res.status(404).json({

        success: false,

        version: VERSION,

        mode: LIVE_MODE ? "live" : "test",

        message:
            `Route API introuvable : ${req.method} ${req.originalUrl}`

    });

});


// =====================================
// FRONTEND LOCAL
// =====================================

function sendLocalFile(files) {

    return (req, res, next) => {

        for (const filename of files) {

            const filePath = path.join(
                PROJECT_DIR,
                filename
            );

            if (existsSync(filePath)) {

                return res.sendFile(

                    filePath,

                    {
                        dotfiles: "deny"
                    },

                    error => {

                        if (error) next(error);

                    }

                );
            }
        }

        next();

    };
}


// =====================================
// ACCES AUX FICHIERS LOCAUX
// =====================================

if (LOCAL_PREVIEW) {

// =====================================
// SYSTEME MULTILINGUE
// =====================================

app.get(
    "/js/i18n.js",
    sendLocalFile(["js/i18n.js"])
);

app.get(
    "/languages/fr.json",
    sendLocalFile(["languages/fr.json"])
);

app.get(
    "/languages/en.json",
    sendLocalFile(["languages/en.json"])
);

app.get(
    "/languages/ar.json",
    sendLocalFile(["languages/ar.json"])
);
    // PAGE ACCUEIL

    app.get(

        ["/", "/index.html"],

        sendLocalFile([
            "index.html"
        ])

    );


    // PAGE HOTELS

    app.get(

        "/hotels.html",

        sendLocalFile([
            "hotels.html"
        ])

    );


    // CSS HOTELS

    app.get(

        "/css/hotels.css",

        sendLocalFile([

            "css/hotels.css",

            "hotels.css"

        ])

    );

    app.get(

        "/hotels.css",

        sendLocalFile([

            "hotels.css",

            "css/hotels.css"

        ])

    );


    // JAVASCRIPT HOTELS

    app.get(

        "/js/hotels-api.js",

        sendLocalFile([

            "js/hotels-api.js",

            "hotels-api.js"

        ])

    );

    app.get(

        "/hotels-api.js",

        sendLocalFile([

            "hotels-api.js",

            "js/hotels-api.js"

        ])

    );


    // CSS ACCUEIL

    app.get(

        ["/style.css", "/css/style.css"],

        sendLocalFile([

            "css/style.css",

            "style.css"

        ])

    );


    // JAVASCRIPT ACCUEIL

    app.get(

        ["/script.js", "/js/script.js"],

        sendLocalFile([

            "js/script.js",

            "script.js"

        ])

    );


    // =================================
    // NOUVEAU JAVASCRIPT GALERIE
    // =================================

    app.get(

        "/js/galerie.js",

        sendLocalFile([

            "js/galerie.js"

        ])

    );


    // =================================
    // RESSOURCES PUBLIQUES
    // IMAGES ET VIDEOS
    // =================================

    for (const folder of [

        "images",

        "img",

        "assets",

        "fonts",

        "css"

    ]) {

        app.use(

            `/${folder}`,

            express.static(

                path.join(PROJECT_DIR, folder),

                {

                    dotfiles: "deny",

                    index: false,

                    redirect: false

                }

            )

        );
    }

}


// =====================================
// FRONTEND DOSSIER PUBLIC
// =====================================

app.use(

    express.static(PUBLIC_DIR, {

        dotfiles: "deny",

        index: "index.html"

    })

);


// =====================================
// PAGE ACCUEIL BACKEND
// =====================================

app.get("/", (req, res) => {

    res.json({

        success: true,

        message:
            "Backend No Limits Travels operationnel",

        version: VERSION,

        mode: LIVE_MODE ? "live" : "test",

        port: PORT

    });

});


// =====================================
// HOTELS.HTML INTROUVABLE
// =====================================

app.get("/hotels.html", (req, res) => {

    res.status(404).json({

        success: false,

        message:
            "Le fichier hotels.html est introuvable",

        solution:
            "Placez hotels.html dans le dossier public ou a la racine pour le test local."

    });

});


// =====================================
// GESTION DES ROUTES NON TROUVEES
// =====================================

app.use((req, res) => {

    res.status(404).json({

        success: false,

        version: VERSION,

        mode: LIVE_MODE ? "live" : "test",

        message:
            `Route introuvable : ${req.method} ${req.path}`

    });

});


// =====================================
// GESTION DES ERREURS EXPRESS
// =====================================

app.use((error, req, res, next) => {

    console.error(error.message);

    if (res.headersSent) {

        return next(error);

    }

    res.status(error.status || 500).json({

        success: false,

        message:
            "Erreur lors du traitement de la requete"

    });

});


// =====================================
// DEMARRAGE DU SERVEUR
// =====================================

const server = app.listen(PORT, HOST, () => {

    console.log("======================================");

    console.log("NO LIMITS TRAVELS BY EYA");

    console.log(`VERSION : ${VERSION}`);

    console.log(
        `MODE : ${LIVE_MODE ? "LIVE" : "TEST"}`
    );

    console.log(
        `Serveur : http://${HOST}:${PORT}`
    );

    console.log("--------------------------------------");

    console.log("SITE WEB");

    console.log(`http://${HOST}:${PORT}/`);

    console.log(`http://${HOST}:${PORT}/hotels.html`);

    console.log("--------------------------------------");

    console.log("API DISPONIBLES");

    console.log("GET  /api/status");

    console.log("GET  /api/cities");

    console.log("GET  /api/hotels/by-city");

    console.log("POST /api/hotels/search");

    console.log("GET  /api/catalogue/hotels");

    console.log("GET  /api/catalogue/hotels/:id");

    console.log("GET  /api/catalogue/offers");

    console.log("======================================");

});


// =====================================
// GESTION DES ERREURS SERVEUR
// =====================================

server.on("error", error => {

    if (error.code === "EADDRINUSE") {

        console.error(

            `ERREUR : Le port ${PORT} est deja utilise.`

        );

        console.error(

            "Arretez l'ancien serveur avant de continuer."

        );

    } else {

        console.error(error.message);

    }

    process.exitCode = 1;

});