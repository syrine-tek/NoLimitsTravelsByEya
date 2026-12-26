/* No Limits Travels by Eya — lecteur vidéo et visionneuse photo.
   Uniquement frontend : ne pas coller dans server.js. */
(() => {
    "use strict";
    if (typeof document === "undefined" || typeof window === "undefined") return;

    const init = () => {
        const byId = id => document.getElementById(id);
        const gallery = byId("galerie");
        const videoModal = byId("reelModal");
        const video = byId("reelPlayer");
        const videoTitle = byId("reelTitle");
        const videoError = byId("reelError");
        const download = byId("reelDownload");
        const photoModal = byId("nltPhotoModal");
        const photo = byId("nltPhotoPlayer");
        const photoTitle = byId("nltPhotoTitle");
        const photoError = byId("nltPhotoError");
        const closeVideo = byId("closeReel");
        const closePhoto = byId("nltClosePhoto");

        if (!gallery || !videoModal || !video || !videoTitle || !videoError || !download ||
            !photoModal || !photo || !photoTitle || !photoError || !closeVideo || !closePhoto) return;
        if (gallery.dataset.nltGalleryReady === "true") return;
        gallery.dataset.nltGalleryReady = "true";

        const controls = byId("reelControls");
        const toggle = byId("reelToggle");
        const toggleText = byId("reelToggleText");
        const progress = byId("reelProgress");
        const time = byId("reelTime");
        const mute = byId("reelMute");
        const fullscreen = byId("reelFullscreen");
        const custom = Boolean(controls && toggle && toggleText && progress && time && mute && fullscreen);

        const photoControls = byId("nltPhotoControls");
        const prevPhoto = byId("nltPrevPhoto");
        const nextPhoto = byId("nltNextPhoto");
        const photoCount = byId("nltPhotoCount");
        const photoNavigation = Boolean(photoControls && prevPhoto && nextPhoto && photoCount);

        let opener = null;
        let previousOverflow = "";
        let activeModal = null;
        let photos = [];
        let photoIndex = -1;
        let fullscreenPending = false;

        function mediaSize(modal, width, height, fallback) {
            const ratio = width > 0 && height > 0 ? width / height : fallback;
            // Conserver le format réel, avec un cadre raisonnable pour les panoramas extrêmes.
            const safe = Math.max(.28, Math.min(4, ratio));
            modal.style.setProperty("--media-ratio", String(safe));
            modal.dataset.orientation = ratio >= 1.15 ? "landscape" : "portrait";
        }

        function show(modal, sourceButton) {
            if (activeModal && activeModal !== modal) activeModal.close();
            if (!activeModal) previousOverflow = document.body.style.overflow;
            opener = sourceButton;
            if (!modal.open) modal.showModal();
            activeModal = modal;
            document.body.style.overflow = "hidden";
        }

        function finish(modal) {
            if (activeModal !== modal) return;
            document.body.style.overflow = previousOverflow;
            activeModal = null;
            const target = opener;
            opener = null;
            if (target?.isConnected) target.focus({ preventScroll: true });
        }

        function formatTime(seconds) {
            if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
            const s = Math.floor(seconds);
            return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
        }

        function icon(button, name) {
            const node = button.querySelector("i");
            if (node) node.className = "fa-solid " + name;
        }

        function buttonLabel(button, label) {
            button.setAttribute("aria-label", label);
            button.title = label;
        }

        function updateControls() {
            if (!custom) return;
            const playing = !video.paused && !video.ended;
            toggleText.textContent = playing ? "Pause" : "Lire";
            icon(toggle, playing ? "fa-pause" : "fa-play");
            buttonLabel(toggle, playing ? "Mettre en pause" : "Lire la vidéo");

            const silent = video.muted || video.volume === 0;
            icon(mute, silent ? "fa-volume-xmark" : "fa-volume-high");
            buttonLabel(mute, silent ? "Activer le son" : "Couper le son");
            mute.setAttribute("aria-pressed", String(silent));

            const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
            progress.disabled = !duration;
            progress.max = String(duration || 1);
            progress.value = String(duration ? Math.min(video.currentTime || 0, duration) : 0);
            time.textContent = formatTime(video.currentTime) + " / " + formatTime(duration);
            progress.setAttribute("aria-valuetext", time.textContent);
        }

        function playVideo() {
            if (video.ended && Number.isFinite(video.duration)) video.currentTime = 0;
            const pending = video.play();
            if (pending?.catch) pending.catch(updateControls);
        }

        function openVideo(button) {
            const preview = button.querySelector("video");
            const source = preview?.getAttribute("src") || button.dataset.src;
            if (!source) return;

            videoTitle.textContent = (window.NLTI18n?.sourceText(button.querySelector(".gallery-overlay")) || button.querySelector(".gallery-overlay")?.textContent || "").trim() || "Vidéo";
            videoError.hidden = true;
            video.hidden = false;
            download.href = source;
            mediaSize(videoModal, preview?.videoWidth, preview?.videoHeight, 9 / 16);
            video.src = source;
            video.muted = false;
            video.load();

            if (custom) {
                controls.hidden = false;
                video.controls = false;
            } else {
                video.controls = true;
            }

            show(videoModal, button);
            closeVideo.focus({ preventScroll: true });
            updateControls();
            playVideo();
        }

        function renderPhoto(button) {
            const preview = button.querySelector("img");
            const source = button.dataset.src || preview?.getAttribute("src");
            if (!source) return;
            photoTitle.textContent = (window.NLTI18n?.sourceText(button.querySelector(".gallery-overlay")) || button.querySelector(".gallery-overlay")?.textContent || "").trim() || "Photo";
            photo.alt = preview?.alt || photoTitle.textContent;
            photoError.hidden = true;
            photo.hidden = false;
            mediaSize(photoModal, preview?.naturalWidth, preview?.naturalHeight, 4 / 3);
            photo.src = source;
            if (photoNavigation) {
                photoControls.hidden = photos.length < 2;
                photoCount.textContent = (photoIndex + 1) + " / " + photos.length;
            }
        }

        function openPhoto(button) {
            photos = Array.from(gallery.querySelectorAll(".gallery-item[data-type]"))
                .filter(item => item.dataset.type === "photo" && !item.hidden);
            photoIndex = photos.indexOf(button);
            if (photoIndex < 0) { photos = [button]; photoIndex = 0; }
            show(photoModal, button);
            renderPhoto(button);
            closePhoto.focus({ preventScroll: true });
        }

        function movePhoto(direction) {
            if (!photoModal.open || photos.length < 2) return;
            photoIndex = (photoIndex + direction + photos.length) % photos.length;
            renderPhoto(photos[photoIndex]);
        }

        function filterItems(filter) {
            gallery.querySelectorAll(".filter-btn[data-filter]").forEach(button => {
                const selected = button.dataset.filter === filter;
                button.classList.toggle("active", selected);
                button.setAttribute("aria-pressed", String(selected));
            });
            gallery.querySelectorAll(".gallery-item[data-type]").forEach(button => {
                button.hidden = filter !== "all" && button.dataset.type !== filter;
            });
        }

        // Intercepter les actions de galerie uniquement, pas le reste de script.js.
        window.addEventListener("click", event => {
            if (!(event.target instanceof Element)) return;
            const filter = event.target.closest("#galerie .filter-btn[data-filter]");
            const button = event.target.closest("#galerie .gallery-item[data-type]");
            if (!filter && !button) return;
            event.preventDefault();
            event.stopImmediatePropagation();
            if (filter) filterItems(filter.dataset.filter);
            else if (button.dataset.type === "video") openVideo(button);
            else if (button.dataset.type === "photo") openPhoto(button);
        }, true);

        if (custom) {
            toggle.addEventListener("click", () => {
                if (video.paused || video.ended) playVideo();
                else video.pause();
                updateControls();
            });
            mute.addEventListener("click", () => {
                if (video.muted || video.volume === 0) {
                    video.muted = false;
                    if (video.volume === 0) video.volume = 1;
                } else video.muted = true;
                updateControls();
            });
            progress.addEventListener("input", () => {
                const value = Number(progress.value);
                if (Number.isFinite(video.duration) && Number.isFinite(value)) {
                    video.currentTime = Math.max(0, Math.min(video.duration, value));
                    updateControls();
                }
            });
            video.addEventListener("click", () => {
                if (video.controls || !videoModal.open) return;
                if (video.paused || video.ended) playVideo();
                else video.pause();
            });
            for (const event of ["play", "pause", "ended", "timeupdate", "durationchange", "volumechange", "loadedmetadata"]) {
                video.addEventListener(event, updateControls);
            }
            fullscreen.hidden = !(video.requestFullscreen || video.webkitEnterFullscreen);
            const restoreNativeControls = () => {
                if (!document.fullscreenElement && !video.webkitDisplayingFullscreen && !fullscreenPending && videoModal.open) {
                    video.controls = false;
                }
            };
            fullscreen.addEventListener("click", async () => {
                video.controls = true;
                fullscreenPending = true;
                try {
                    if (video.requestFullscreen) await video.requestFullscreen();
                    else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
                } catch {
                    video.controls = false;
                } finally {
                    fullscreenPending = false;
                    restoreNativeControls();
                }
            });
            document.addEventListener("fullscreenchange", restoreNativeControls);
            video.addEventListener("webkitendfullscreen", restoreNativeControls);
        }

        if (photoNavigation) {
            prevPhoto.addEventListener("click", () => movePhoto(-1));
            nextPhoto.addEventListener("click", () => movePhoto(1));
            photoModal.addEventListener("keydown", event => {
                if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                    event.preventDefault();
                    movePhoto(event.key === "ArrowLeft" ? -1 : 1);
                }
            });
        }

        video.addEventListener("loadedmetadata", () => {
            if (videoModal.open) mediaSize(videoModal, video.videoWidth, video.videoHeight, 9 / 16);
        });
        photo.addEventListener("load", () => {
            if (photoModal.open) mediaSize(photoModal, photo.naturalWidth, photo.naturalHeight, 4 / 3);
        });

        closeVideo.addEventListener("click", () => videoModal.close());
        closePhoto.addEventListener("click", () => photoModal.close());

        for (const modal of [videoModal, photoModal]) {
            modal.addEventListener("click", event => {
                if (event.target === modal) modal.close();
            });
        }
        videoModal.addEventListener("close", () => {
            video.pause();
            video.removeAttribute("src");
            video.load();
            video.controls = true;
            if (controls) controls.hidden = true;
            fullscreenPending = false;
            videoError.hidden = true;
            finish(videoModal);
        });
        photoModal.addEventListener("close", () => {
            photo.removeAttribute("src");
            photoError.hidden = true;
            photos = [];
            photoIndex = -1;
            finish(photoModal);
        });
        video.addEventListener("error", () => {
            if (!videoModal.open || !video.hasAttribute("src")) return;
            videoError.hidden = false;
        });
        photo.addEventListener("error", () => {
            if (!photoModal.open || !photo.hasAttribute("src")) return;
            photo.hidden = true;
            photoError.hidden = false;
        });
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
    else init();
})();
