/* No Limits Travels by Eya
   Système multilingue FR / AR / EN
*/

(() => {
    "use strict";

    const root = document.documentElement;

    const ALLOWED = ["fr", "ar", "en"];
    const STORAGE_KEY = "nlt.language";

    const BASE = new URL(
        "../languages/",
        document.currentScript.src
    );

    let language = "fr";
    let dictionary = {};
    let sequence = 0;

    const cache = new Map();
    const textRecords = new WeakMap();
    const attributeRecords = new WeakMap();

    const attributes = [
        "aria-label",
        "placeholder",
        "title",
        "alt",
        "content"
    ];

    // Traductions minimales de secours
    const fallback = {
        en: {
            "Accueil": "Home",
            "Hôtels": "Hotels",
            "À propos": "About us",
            "Nos services": "Our services",
            "Destinations": "Destinations",
            "Galerie": "Gallery",
            "Contact": "Contact",
            "Contactez-nous": "Contact us",
            "Rechercher": "Search",
            "Continuer": "Continue",
            "Modifier": "Edit",
            "Destination": "Destination",
            "Arrivée": "Check-in",
            "Départ": "Check-out",
            "Chambre": "Room",
            "Chambres": "Rooms",
            "Adulte": "Adult",
            "Adultes": "Adults",
            "Enfant": "Child",
            "Enfants": "Children",
            "Nom et prénom": "Full name",
            "Demande de réservation": "Booking request",
            "Demander une réservation": "Request a booking",
            "Voir les détails et les tarifs": "View details and rates",
            "Trouvez votre hôtel idéal": "Find your ideal hotel",
            "Tunisie": "Tunisia",
            "DT": "TND"
        },

        ar: {
            "Accueil": "الرئيسية",
            "Hôtels": "الفنادق",
            "À propos": "من نحن",
            "Nos services": "خدماتنا",
            "Destinations": "الوجهات",
            "Galerie": "معرض الصور",
            "Contact": "اتصل بنا",
            "Contactez-nous": "تواصل معنا",
            "Rechercher": "بحث",
            "Continuer": "متابعة",
            "Modifier": "تعديل",
            "Destination": "الوجهة",
            "Arrivée": "الوصول",
            "Départ": "المغادرة",
            "Chambre": "غرفة",
            "Chambres": "الغرف",
            "Adulte": "بالغ",
            "Adultes": "البالغون",
            "Enfant": "طفل",
            "Enfants": "الأطفال",
            "Nom et prénom": "الاسم واللقب",
            "Demande de réservation": "طلب حجز",
            "Demander une réservation": "اطلب حجزاً",
            "Voir les détails et les tarifs": "عرض التفاصيل والأسعار",
            "Trouvez votre hôtel idéal": "اعثر على فندقك المثالي",
            "Tunisie": "تونس",
            "DT": "د.ت"
        }
    };

    // ===================================
    // NORMALISATION DES TEXTES
    // ===================================

    function normalize(value) {
        return String(value || "")
            .replace(/\s+/g, " ")
            .replace(/[’‘]/g, "'")
            .trim()
            .toLowerCase();
    }

    // ===================================
    // CHARGEMENT DES TRADUCTIONS
    // ===================================

    async function loadDictionary(lang) {

        if (lang === "fr") {
            return {};
        }

        if (cache.has(lang)) {
            return cache.get(lang);
        }

        let data = { ...fallback[lang] };

        try {

            const response = await fetch(
                new URL(`${lang}.json`, BASE)
            );

            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }

            const translations = await response.json();

            data = {
                ...data,
                ...translations
            };

        } catch (error) {

            console.warn(
                `Dictionnaire ${lang} indisponible :`,
                error.message
            );

        }

        const result = Object.create(null);

        Object.entries(data).forEach(([key, value]) => {

            if (typeof value === "string") {
                result[normalize(key)] = value;
            }

        });

        cache.set(lang, result);

        return result;
    }

    // ===================================
    // TRADUCTION DES TEXTES
    // ===================================

    function translate(value, depth = 0) {

        const original = String(value ?? "");
        const text = original.trim();

        if (
            language === "fr" ||
            !text ||
            depth > 8
        ) {
            return original;
        }

        let result = dictionary[normalize(text)];

        if (result === undefined) {

            let match;

            // Chambre 1, Adulte 2, Enfant 1...
            match = text.match(
                /^(Chambre|Adulte|Enfant)\s+(\d+)$/i
            );

            if (match) {

                result =
                    translate(match[1], depth + 1) +
                    " " +
                    match[2];

            }

            // Exemple : 49 hôtels
            else if ((match = text.match(
                /^(\d+)\s+hôtels?$/i
            ))) {

                result = language === "ar"
                    ? `${match[1]} فندق`
                    : `${match[1]} ${Number(match[1]) === 1
                        ? "hotel"
                        : "hotels"}`;

            }

            // Exemple : Sousse (49 hôtels)
            else if ((match = text.match(
                /^(.+?)\s*\((\d+)\s+hôtels?\)$/i
            ))) {

                result =
                    translate(match[1], depth + 1) +
                    " (" +
                    translate(
                        `${match[2]} hôtels`,
                        depth + 1
                    ) +
                    ")";

            }

            // Prix
            else if ((match = text.match(
                /^([\d.,\s]+)\s+DT$/
            ))) {

                result =
                    match[1] +
                    " " +
                    translate("DT", depth + 1);

            }

            // Formules composées
            else if (/( · | — | : |, )/.test(text)) {

                result = text
                    .split(/( · | — | : |, )/)
                    .map((part, index) => {

                        return index % 2
                            ? part
                            : translate(part, depth + 1);

                    })
                    .join("");

            }

            else {
                result = text;
            }

        }

        const start = original.indexOf(text);

        return (
            original.slice(0, start) +
            result +
            original.slice(start + text.length)
        );
    }

    // ===================================
    // CONSERVER LE TEXTE ORIGINAL
    // ===================================

    function getOriginal(node) {

        const record = textRecords.get(node);

        if (
            record &&
            node.nodeValue === record.last
        ) {
            return record.source;
        }

        return node.nodeValue;
    }

    function sourceText(element) {

        if (!element) return "";

        const walker = document.createTreeWalker(
            element,
            NodeFilter.SHOW_TEXT
        );

        const values = [];

        while (walker.nextNode()) {

            values.push(
                getOriginal(walker.currentNode)
            );

        }

        return values.join("");
    }

    // ===================================
    // ÉLÉMENTS À NE PAS TRADUIRE
    // ===================================

    function shouldSkip(element) {

        if (!element) return true;

        return Boolean(
            element.closest(
                "script, style, noscript, template, " +
                "textarea, [contenteditable='true'], " +
                "[data-nlt-skip]"
            )
        );
    }

    // ===================================
    // TRADUCTION DES NŒUDS TEXTE
    // ===================================

    function translateNode(node) {

        const parent = node.parentElement;

        if (shouldSkip(parent)) return;

        const source = getOriginal(node);

        if (!source || !source.trim()) return;

        let translated;

        if (parent.hasAttribute("data-nlt-description")) {

            const supplied = language === "fr"
                ? ""
                : parent.getAttribute(
                    `data-nlt-${language}`
                );

            translated = supplied || source;

            parent.toggleAttribute(
                "data-nlt-fallback",
                language !== "fr" && !supplied
            );

        } else {

            translated = translate(source);

        }

        // Conserver les valeurs techniques des listes
        if (
            parent.tagName === "OPTION" &&
            !parent.hasAttribute("value") &&
            translated !== source
        ) {

            parent.value = parent.value;

        }

        textRecords.set(node, {
            source: source,
            last: translated
        });

        if (node.nodeValue !== translated) {

            node.nodeValue = translated;

        }
    }

    // ===================================
    // TRADUCTION DES ATTRIBUTS HTML
    // ===================================

    function translateAttributes(element) {

        if (shouldSkip(element)) return;

        let records = attributeRecords.get(element);

        if (!records) {

            records = new Map();

            attributeRecords.set(element, records);

        }

        attributes.forEach(attribute => {

            if (
                attribute === "content" &&
                !element.matches('meta[name="description"]')
            ) {
                return;
            }

            const value = element.getAttribute(attribute);

            if (value === null) return;

            const record = records.get(attribute);

            const source = record && value === record.last
                ? record.source
                : value;

            const translated = translate(source);

            records.set(attribute, {
                source: source,
                last: translated
            });

            if (value !== translated) {

                element.setAttribute(
                    attribute,
                    translated
                );

            }

        });
    }

    // ===================================
    // TRADUCTION DE LA PAGE
    // ===================================

    function translatePage(element = root) {

        if (!element) return;

        if (element.nodeType === 3) {

            translateNode(element);

            return;
        }

        if (
            element.nodeType !== 1 ||
            shouldSkip(element)
        ) {
            return;
        }

        translateAttributes(element);

        element.querySelectorAll(
            "[aria-label], [placeholder], [title], [alt], " +
            "meta[name='description']"
        ).forEach(translateAttributes);

        const walker = document.createTreeWalker(
            element,
            NodeFilter.SHOW_TEXT
        );

        while (walker.nextNode()) {

            translateNode(walker.currentNode);

        }
    }

    // ===================================
    // DESIGN DU BOUTON ACTIF
    // ===================================

    function updateButtons() {

        const select =
            document.getElementById("nltLanguage");

        if (select) {

            select.value = language;

        }

        document.querySelectorAll(
            ".nlt-language button[data-lang]"
        ).forEach(button => {

            const active =
                button.dataset.lang === language;

            button.classList.toggle(
                "active",
                active
            );

            button.setAttribute(
                "aria-pressed",
                String(active)
            );

        });
    }

    // ===================================
    // CHANGEMENT DE LANGUE
    // ===================================

    async function changeLanguage(lang) {

        if (!ALLOWED.includes(lang)) return false;

        const request = ++sequence;

        try {

            const translations =
                await loadDictionary(lang);

            if (request !== sequence) return false;

            language = lang;
            dictionary = translations;

            root.lang = lang;

            // Arabe : droite vers gauche
            root.dir = lang === "ar"
                ? "rtl"
                : "ltr";

            try {

                localStorage.setItem(
                    STORAGE_KEY,
                    lang
                );

            } catch (error) {}

            translatePage();
            updateButtons();

            document.dispatchEvent(
                new CustomEvent(
                    "nlt:languagechange",
                    { detail: lang }
                )
            );

            console.log(
                "Langue sélectionnée :",
                lang
            );

            return true;

        } catch (error) {

            console.error(
                "Erreur de traduction :",
                error
            );

            return false;
        }
    }

    // ===================================
    // BOUTONS FR / AR / EN
    // ===================================

    function initialize() {

        // Gestion directe des clics
        document.addEventListener(
            "click",
            event => {

                const button = event.target.closest(
                    ".nlt-language button[data-lang]"
                );

                if (!button) return;

                event.preventDefault();

                event.stopImmediatePropagation();

                changeLanguage(button.dataset.lang);

            },
            true
        );

        // Compatibilité avec l'ancien select
        const select =
            document.getElementById("nltLanguage");

        if (select) {

            select.addEventListener(
                "change",
                () => {

                    changeLanguage(select.value);

                }
            );

        }

        // Traduire les hôtels et offres ajoutés
        // dynamiquement par hotels-api.js
        const observer = new MutationObserver(records => {

            const added = new Set();

            records.forEach(record => {

                if (record.type === "attributes") {

                    translateAttributes(record.target);

                } else if (
                    record.type === "characterData"
                ) {

                    translateNode(record.target);

                } else {

                    record.addedNodes.forEach(node => {

                        added.add(node);

                    });

                }

            });

            added.forEach(node => {

                if (node.isConnected) {

                    translatePage(node);

                }

            });

        });

        observer.observe(root, {

            subtree: true,
            childList: true,
            characterData: true,
            attributes: true,
            attributeFilter: attributes

        });

        // Restaurer la langue du visiteur
        let savedLanguage = "fr";

        try {

            const saved =
                localStorage.getItem(STORAGE_KEY);

            if (ALLOWED.includes(saved)) {

                savedLanguage = saved;

            }

        } catch (error) {}

        changeLanguage(savedLanguage);

        // Synchronisation entre les onglets
        window.addEventListener("storage", event => {

            if (
                event.key === STORAGE_KEY &&
                ALLOWED.includes(event.newValue) &&
                event.newValue !== language
            ) {

                changeLanguage(event.newValue);

            }

        });
    }

    // ===================================
    // COMPATIBILITÉ HOTELS-API.JS
    // ===================================

    window.NLTI18n = {

        t: translate,

        sourceText: sourceText,

        change: changeLanguage,

        get language() {
            return language;
        }

    };

    // ===================================
    // INITIALISATION
    // ===================================

    if (document.readyState === "loading") {

        document.addEventListener(
            "DOMContentLoaded",
            initialize,
            { once: true }
        );

    } else {

        initialize();

    }

})();