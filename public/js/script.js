
// Sélection des éléments
const menuToggle = document.getElementById("menu-toggle");
const navMenu = document.getElementById("nav-menu");

// Ouvrir et fermer le menu
menuToggle.addEventListener("click", function () {
    const isOpen = navMenu.classList.toggle("active");

    menuToggle.setAttribute("aria-expanded", isOpen);
    menuToggle.setAttribute(
        "aria-label",
        isOpen ? "Fermer le menu" : "Ouvrir le menu"
    );

    menuToggle.textContent = isOpen ? "✕" : "☰";
});

// Fermer le menu après avoir sélectionné un lien
document.querySelectorAll(".nav-menu a").forEach(function (link) {
    link.addEventListener("click", function () {
        navMenu.classList.remove("active");
        menuToggle.setAttribute("aria-expanded", "false");
        menuToggle.setAttribute("aria-label", "Ouvrir le menu");
        menuToggle.textContent = "☰";
    });
});

// ==========================
// GALERIE PHOTOS ET VIDEOS
// ==========================

const filterButtons = document.querySelectorAll(".filter-btn");
const galleryItems = document.querySelectorAll(".gallery-item");

const galleryModal = document.getElementById("gallery-modal");
const galleryModalContent = document.getElementById(
    "gallery-modal-content"
);
const galleryClose = document.getElementById("gallery-close");


// 1. FILTRER LES PHOTOS ET VIDEOS

filterButtons.forEach(function (button) {

    button.addEventListener("click", function () {

        filterButtons.forEach(function (btn) {
            btn.classList.remove("active");
            btn.setAttribute("aria-pressed", "false");
        });

        button.classList.add("active");
        button.setAttribute("aria-pressed", "true");

        const filter = button.dataset.filter;

        galleryItems.forEach(function (item) {

            const type = item.dataset.type;

            item.hidden = filter !== "all" && filter !== type;

        });

    });

});


// 2. OUVRIR UNE PHOTO OU UNE VIDEO

galleryItems.forEach(function (item) {

    item.addEventListener("click", function () {

        const type = item.dataset.type;
        const src = item.dataset.src;

        galleryModalContent.replaceChildren();

        // AFFICHER UNE PHOTO

        if (type === "photo") {

            const image = document.createElement("img");

            image.src = src;
            image.alt = item.querySelector("img").alt;

            galleryModalContent.appendChild(image);

        }

        // AFFICHER UNE VIDEO

        if (type === "video") {

            const video = document.createElement("video");

            video.src = src;
            video.controls = true;
            video.playsInline = true;
            video.preload = "metadata";

            video.setAttribute(
                "aria-label",
                item.getAttribute("aria-label")
            );

            galleryModalContent.appendChild(video);

        }

        galleryModal.showModal();

        document.body.style.overflow = "hidden";

    });

});


// 3. FERMER LA FENETRE

galleryClose.addEventListener("click", function () {

    galleryModal.close();

});


// 4. FERMER EN CLIQUANT EN DEHORS

galleryModal.addEventListener("click", function (event) {

    if (event.target === galleryModal) {

        galleryModal.close();

    }

});


// 5. ARRETER LA VIDEO A LA FERMETURE

galleryModal.addEventListener("close", function () {

    const video = galleryModalContent.querySelector("video");

    if (video) {
        video.pause();
    }

    galleryModalContent.replaceChildren();

    document.body.style.overflow = "";

});

// ==========================
// ANNEE AUTOMATIQUE FOOTER
// ==========================

const currentYear = document.getElementById("current-year");

if (currentYear) {

    currentYear.textContent = new Date().getFullYear();

}

// HEADER AU DEFILEMENT

const siteHeader = document.querySelector(".header");

function updateHeader() {

    siteHeader.classList.toggle(
        "scrolled",
        window.scrollY > 50
    );

}

window.addEventListener("scroll", updateHeader, {
    passive: true
});

updateHeader();

// MENU ACTIF SELON LA SECTION

const pageSections = document.querySelectorAll(
    "main section[id]"
);

const navigationLinks = document.querySelectorAll(
    ".nav-menu a"
);

function updateActiveMenu() {

    const position =
        window.scrollY + siteHeader.offsetHeight + 100;

    let currentSection = "";

    pageSections.forEach(function (section) {

        if (position >= section.offsetTop) {
            currentSection = section.id;
        }

    });

    navigationLinks.forEach(function (link) {

        const isActive =
            link.getAttribute("href") === "#" + currentSection;

        link.classList.toggle("active", isActive);

        if (isActive) {
            link.setAttribute("aria-current", "location");
        } else {
            link.removeAttribute("aria-current");
        }

    });

}

window.addEventListener("scroll", updateActiveMenu, {
    passive: true
});

window.addEventListener("resize", updateActiveMenu);

updateActiveMenu();

// ANIMATIONS D'APPARITION

const animatedElements = document.querySelectorAll(
    ".about-image, " +
    ".about-content, " +
    ".value-card, " +
    ".services-heading, " +
    ".service-card, " +
    ".destinations-heading, " +
    ".destination-card, " +
    ".gallery-heading, " +
    ".gallery-item, " +
    ".contact-heading, " +
    ".contact-info, " +
    ".contact-map"
);

if (
    "IntersectionObserver" in window &&
    !window.matchMedia(
        "(prefers-reduced-motion: reduce)"
    ).matches
) {

    const revealObserver = new IntersectionObserver(
        function (entries, observer) {

            entries.forEach(function (entry) {

                if (entry.isIntersecting) {

                    entry.target.classList.add("visible");

                    observer.unobserve(entry.target);

                }

            });

        },
        {
            threshold: 0.08
        }
    );

    animatedElements.forEach(function (element) {

        element.classList.add("reveal");

        revealObserver.observe(element);

    });

}

// RETOUR EN HAUT

const backToTop = document.getElementById("back-to-top");

function updateBackToTop() {

    backToTop.hidden = window.scrollY <= 400;

}

window.addEventListener("scroll", updateBackToTop, {
    passive: true
});

backToTop.addEventListener("click", function () {

    const reducedMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)"
    ).matches;

    window.scrollTo({
        top: 0,
        behavior: reducedMotion ? "auto" : "smooth"
    });

});

updateBackToTop();
