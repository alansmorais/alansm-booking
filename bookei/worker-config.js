// Worker API configuration for AlanSM Booking.
// Routes production domains to the production Worker and preview deployments to the preview Worker.
(() => {
  const hostname = String(window.location.hostname || "").toLowerCase();
  const isPreview =
    hostname === "preview.alansm-booking-preview.pages.dev" ||
    hostname === "1b9158c1.alansm-booking-preview.pages.dev" ||
    hostname.startsWith("preview.");
  const defaultWorker = isPreview
    ? "https://alansm-booking-api-preview.alanpkmorais.workers.dev"
    : "https://alansm-booking-api-production.alanpkmorais.workers.dev";
  window.BOOKING_API_BASE_URL = window.BOOKING_API_BASE_URL || defaultWorker;
})();
