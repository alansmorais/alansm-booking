// Worker API configuration for AlanSM Booking.
// Automatically connects to the production Worker in production, and Preview Worker in preview.
(() => {
  const isPreview = window.location.hostname.includes("preview");
  const defaultWorker = isPreview
    ? "https://alansm-booking-api-preview.alanpkmorais.workers.dev"
    : "https://alansm-booking-api-production.alanpkmorais.workers.dev";
  window.BOOKING_API_BASE_URL = window.BOOKING_API_BASE_URL || defaultWorker;
})();
